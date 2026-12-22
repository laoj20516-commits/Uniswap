/**
 * Shared R558 lab-host bind (one DeviceApproval approve-once, no watch loop).
 * Caller supplies an already-acquired Owner session — do not unlock again.
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createPrivateKey, sign, randomUUID} from 'node:crypto';
import {deviceApprovalPayload} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {httpCall, ownersMatch, resolveExplicitTargetOwner} from './r558-owner-session.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadV25() {
  const cfgPath = process.env.V25_CONFIG
    || path.join(process.env.LOCALAPPDATA || '', 'SyncNode', 'v25', 'v25.local.json');
  if (!fs.existsSync(cfgPath)) throw Error('V25_CONFIG missing — npm run stack:restart first');
  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
  const ca = config.v24ApprovalRelay?.caFile
    ? fs.readFileSync(config.v24ApprovalRelay.caFile)
    : fs.readFileSync(path.join(pkg, 'certs', 'cert.pem'));
  const v25Origin = (process.env.V25_ORIGIN || config.origin || 'https://127.0.0.1:8785').replace(/\/$/, '');
  const relayOrigin = (config.v24ApprovalRelay?.origin || 'https://127.0.0.1:8443').replace(/\/$/, '');
  const adminToken = fs.readFileSync(config.v24ApprovalRelay.adminTokenFile, 'utf8').trim();
  return {cfgPath, config, ca, v25Origin, relayOrigin, adminToken};
}

export function ensureLabHost(config) {
  const secrets = path.resolve(path.dirname(config.v24StateFile), '..', 'secrets');
  const p = path.join(secrets, 'r558-lab-host-device.json');
  if (!fs.existsSync(p)) {
    const enroll = spawnSync(process.execPath, [path.join(pkg, 'scripts', 'r558-lab-host-device.mjs'), 'enroll'], {
      encoding: 'utf8', cwd: pkg, env: process.env,
    });
    if (enroll.status !== 0) throw Error('lab host enroll failed: ' + (enroll.stderr || enroll.stdout));
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function deviceSigned(record, action, extra = {}) {
  const envelope = {
    deviceId: record.deviceId,
    action,
    timestamp: Date.now(),
    nonce: randomUUID().replace(/-/g, '') + 'aabbccdd',
    ...extra,
  };
  const data = Buffer.from(JSON.stringify(envelope));
  const key = createPrivateKey(record.privateKeyPem);
  return {
    deviceId: record.deviceId,
    payload: data.toString('base64'),
    signature: sign('sha256', data, key).toString('base64'),
  };
}

function approveRow(record, row) {
  const fields = {
    deviceId: record.deviceId,
    ownerAddress: row.plan.walletAddress,
    workflowId: row.workflowId || row.plan.id,
    planHash: row.planHash,
    nonce: row.nonce,
    expiresAt: row.expiresAt,
  };
  const key = createPrivateKey(record.privateKeyPem);
  return {
    ...fields,
    signature: sign('sha256', Buffer.from(deviceApprovalPayload(fields), 'utf8'), key).toString('base64'),
  };
}

/**
 * @param {{
 *   config: object, ca: Buffer|string, v25Origin: string, relayOrigin: string, adminToken: string,
 *   session: {token: string, owner?: string, ownerBase58?: string, method?: string},
 *   host?: object,
 * }} ctx
 */
export async function bindLabHostDevice(ctx) {
  const {config, ca, v25Origin, relayOrigin, adminToken, session} = ctx;
  const host = ctx.host || ensureLabHost(config);
  const deviceId = (process.env.R558_DEVICE_ID || host.deviceId).toLowerCase();
  if (deviceId !== host.deviceId) {
    throw Error('R558_DEVICE_ID must be the lab host (phone keys are not on this PC)');
  }
  const token = session.token;
  const ownerHex = session.owner;
  const target = session.target || resolveExplicitTargetOwner();
  if (!target) {
    throw Error('TARGET_OWNER_REQUIRED on session — acquireOwnerSession must set target from WC or env');
  }

  const before = await httpCall(v25Origin, ca, 'GET', '/api/owner-migration/handoff-status', undefined, token);
  if (before.status !== 200) throw Error('handoff failed: ' + JSON.stringify(before.body));

  const handoffOwner = before.body?.ownerAddress || before.body?.owner;
  if (!ownersMatch(handoffOwner || ownerHex, target.hex)) {
    throw Error(
      `TARGET_OWNER_MISMATCH: session/handoff owner ${handoffOwner || ownerHex} ≠ target ${target.base58} — refuse wrong-Owner bind bypass`,
    );
  }

  let ownerOut = session.ownerBase58 || target.base58 || before.body?.ownerAddress;
  if (!ownerOut && ownerHex) {
    try { ownerOut = base58FromHex41(ownerHex); } catch { ownerOut = ownerHex; }
  }

  // alreadyBound only if THIS target Owner already has bindings — never credit another Owner's count.
  if (before.body.boundDeviceCount > 0 && before.body.deviceBindingStatus === 'BOUND') {
    const diag = await httpCall(
      v25Origin, ca, 'GET',
      `/api/device-binding/diagnostics?deviceId=${encodeURIComponent(deviceId)}`,
      undefined,
      token,
    );
    const labBoundToTarget = diag.status === 200 && (
      diag.body?.boundToThisOwner === true
      || diag.body?.inventory?.some?.((d) => d.deviceId === deviceId && d.boundToThisOwner === true)
    );
    return {
      ok: true,
      alreadyBound: true,
      labHostBoundToTarget: labBoundToTarget === true,
      sessionMethod: session.method,
      targetOwner: target.base58,
      owner: ownerOut,
      boundDeviceCount: before.body.boundDeviceCount,
      deviceBindingStatus: before.body.deviceBindingStatus,
      turn: before.body.turn,
      deviceId,
      LAB_BIND_SUCCESS: true,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  const opts = await httpCall(v25Origin, ca, 'POST', '/api/device-binding/options', {deviceId}, token);
  if (opts.status !== 200) throw Error('binding options failed: ' + JSON.stringify(opts.body));

  const adminRead = await new Promise((resolve, reject) => {
    const u = new URL('/admin/device-approvals/' + encodeURIComponent(opts.body.deviceRequestId), relayOrigin);
    const q = https.request({
      hostname: '127.0.0.1',
      port: Number(u.port || 443),
      path: u.pathname,
      method: 'GET',
      ca,
      headers: {authorization: 'Bearer ' + adminToken},
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => {
        try { resolve({status: r.statusCode, body: JSON.parse(text)}); }
        catch { resolve({status: r.statusCode, body: {raw: text}}); }
      });
    });
    q.on('error', reject);
    q.end();
  });
  const row = adminRead.status === 200 ? adminRead.body : null;
  if (!row?.id) {
    throw Error('no pending approval for lab host — check deviceId matches enroll: ' + JSON.stringify(adminRead.body));
  }

  const approval = approveRow(host, row);
  const result = await httpCall(
    relayOrigin, ca, 'POST', '/device/approval/result',
    deviceSigned(host, '/device/approval/result', {approvalId: row.id, approval}),
  );
  if (result.status !== 200) throw Error('approval result failed: ' + JSON.stringify(result.body));

  const commit = await httpCall(
    v25Origin, ca, 'POST',
    `/api/device-binding/${opts.body.bindingId}/commit`,
    {deviceRequestId: opts.body.deviceRequestId},
    token,
  );
  if (commit.status !== 200) throw Error('commit failed: ' + JSON.stringify(commit.body));

  const after = await httpCall(v25Origin, ca, 'GET', '/api/owner-migration/handoff-status', undefined, token);
  ownerOut = session.ownerBase58 || after.body?.ownerAddress || ownerOut;

  return {
    ok: true,
    bound: true,
    sessionMethod: session.method,
    targetOwner: target.base58,
    owner: ownerOut,
    deviceId,
    boundDeviceCount: after.body?.boundDeviceCount,
    deviceBindingStatus: after.body?.deviceBindingStatus,
    turn: after.body?.turn,
    commit: commit.body,
    LAB_BIND_SUCCESS: after.body?.boundDeviceCount >= 1,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
