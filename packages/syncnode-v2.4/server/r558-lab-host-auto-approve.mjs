/**
 * When a DeviceApproval request targets the enrolled Windows lab-host device
 * (DEVICE_OWNER_BINDING or InitializeOnly), sign with that device's private key
 * (holder we control). Does not approve other paired phones. Does not skip crypto.
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {createPrivateKey, sign, randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {deviceApprovalPayload} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function secretsDirFromConfig(config) {
  return path.resolve(path.dirname(config.v24StateFile || path.join(process.env.LOCALAPPDATA || '', 'SyncNodeV24', 'data')), '..', 'secrets');
}

function loadLabHost(config) {
  const p = path.join(secretsDirFromConfig(config), 'r558-lab-host-device.json');
  if (!fs.existsSync(p)) return null;
  try {
    const record = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (!record?.deviceId || !record?.privateKeyPem) return null;
    return {path: p, record};
  } catch {
    return null;
  }
}

/** Public identifier only — the record's private key never leaves this module. */
export function labHostDeviceId(config) {
  const id = config ? loadLabHost(config)?.record.deviceId : null;
  return typeof id === 'string' && /^[0-9a-f]{64}$/i.test(id) ? id.toLowerCase() : null;
}

function httpsJson({hostname, port, path: route, method, ca, headers, body}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const q = https.request({
      hostname, port, path: route, method, ca,
      headers: {
        ...(payload ? {'content-type': 'application/json', 'content-length': Buffer.byteLength(payload)} : {}),
        ...headers,
      },
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => {
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = {raw: text}; }
        resolve({status: r.statusCode, body: json});
      });
    });
    q.on('error', reject);
    q.end(payload);
  });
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
 * Fire-and-forget: if deviceId is the lab host, read pending approval and submit signature.
 * @returns {Promise<{ok:boolean, skipped?:boolean, reason?:string, approved?:boolean}|null>}
 */
export async function maybeApproveLabHostBinding({config, deviceId, deviceRequestId}) {
  if (!config || typeof deviceId !== 'string' || typeof deviceRequestId !== 'string') {
    return {ok: false, skipped: true, reason: 'MISSING_ARGS'};
  }
  const host = loadLabHost(config);
  if (!host) return {ok: false, skipped: true, reason: 'NO_LAB_HOST_RECORD'};
  if (host.record.deviceId.toLowerCase() !== deviceId.toLowerCase()) {
    return {ok: false, skipped: true, reason: 'NOT_LAB_HOST_DEVICE'};
  }

  const ca = config.v24ApprovalRelay?.caFile
    ? fs.readFileSync(config.v24ApprovalRelay.caFile)
    : fs.readFileSync(path.join(pkg, 'certs', 'cert.pem'));
  const adminToken = fs.readFileSync(config.v24ApprovalRelay.adminTokenFile, 'utf8').trim();
  const relayOrigin = new URL(config.v24ApprovalRelay.origin || 'https://127.0.0.1:8443');

  const adminRead = await httpsJson({
    hostname: '127.0.0.1',
    port: Number(relayOrigin.port || 443),
    path: '/admin/device-approvals/' + encodeURIComponent(deviceRequestId),
    method: 'GET',
    ca,
    headers: {authorization: 'Bearer ' + adminToken},
  });
  const row = adminRead.status === 200 ? adminRead.body : null;
  if (!row?.id) return {ok: false, reason: 'PENDING_ROW_MISSING', status: adminRead.status};

  const approval = approveRow(host.record, row);
  const result = await httpsJson({
    hostname: '127.0.0.1',
    port: Number(relayOrigin.port || 443),
    path: '/device/approval/result',
    method: 'POST',
    ca,
    body: deviceSigned(host.record, '/device/approval/result', {approvalId: row.id, approval}),
  });
  if (result.status !== 200) {
    return {ok: false, reason: 'APPROVAL_RESULT_FAILED', status: result.status, body: result.body};
  }
  return {ok: true, approved: true, deviceId: host.record.deviceId, deviceRequestId};
}
