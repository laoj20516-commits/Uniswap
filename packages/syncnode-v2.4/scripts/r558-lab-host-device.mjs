#!/usr/bin/env node
/**
 * R5.58 Windows lab host device — real P-256 enroll + explicit DeviceApproval signing.
 *
 * This IS holder approval for a device we control on this PC. It does NOT:
 * - auto-authorize the existing 12 phone pairings
 * - skip DeviceApproval
 * - claim PRODUCTION_E2E_SUCCESS / real-wallet custody
 *
 * Usage (stack must be running; admin API loopback only):
 *   node scripts/r558-lab-host-device.mjs enroll
 *   node scripts/r558-lab-host-device.mjs status
 *   node scripts/r558-lab-host-device.mjs watch
 *   node scripts/r558-lab-host-device.mjs approve-once
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {createHash, generateKeyPairSync, sign, createPrivateKey, randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {deviceApprovalPayload} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {defaultAcl} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import {isTransientRelayError, transientBackoffMs} from './relay-transient.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(pkg, '../..');
const cmd = process.argv[2] || 'status';

function loadV25Config() {
  const cfgPath = process.env.V25_CONFIG
    || path.join(process.env.LOCALAPPDATA || '', 'SyncNode', 'v25', 'v25.local.json');
  if (!fs.existsSync(cfgPath)) throw Error('V25_CONFIG / SyncNode v25.local.json missing — start stack first');
  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
  const relay = config.v24ApprovalRelay;
  if (!relay?.origin || !relay?.adminTokenFile) throw Error('v24ApprovalRelay.origin and adminTokenFile required');
  const adminToken = fs.readFileSync(relay.adminTokenFile, 'utf8').trim();
  if (adminToken.length < 32) throw Error('admin token too short');
  const ca = relay.caFile ? fs.readFileSync(relay.caFile) : fs.readFileSync(path.join(pkg, 'certs', 'cert.pem'));
  // Admin enroll uses loopback even when public origin is Tailscale.
  const publicOrigin = new URL(relay.origin);
  const adminOrigin = process.env.R558_RELAY_ADMIN || 'https://127.0.0.1:8443';
  return {config, adminToken, ca, publicOrigin, adminOrigin, cfgPath};
}

function secretsDir(config) {
  const dir = path.join(path.dirname(config.v24StateFile || path.join(process.env.LOCALAPPDATA, 'SyncNodeV24', 'data')), '..', 'secrets');
  const resolved = path.resolve(dir);
  fs.mkdirSync(resolved, {recursive: true});
  return resolved;
}

function hostRecordPath(config) {
  return path.join(secretsDir(config), 'r558-lab-host-device.json');
}

function call(adminOrigin, ca, adminToken, method, route, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(route, adminOrigin);
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const q = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname,
      method,
      ca,
      headers: {
        authorization: 'Bearer ' + adminToken,
        ...(payload ? {'content-type': 'application/json', 'content-length': Buffer.byteLength(payload)} : {}),
      },
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => {
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* keep */ }
        if (r.statusCode === 200 && json) return resolve(json);
        reject(Object.assign(
          Error(`Relay ${method} ${route}: HTTP ${r.statusCode} ${json?.error || text.slice(0, 200)}`),
          {status: r.statusCode},
        ));
      });
    });
    q.on('error', reject);
    q.end(payload);
  });
}

function deviceSigned(adminOrigin, ca, record, action, extra = {}) {
  const envelope = {
    deviceId: record.deviceId,
    action,
    timestamp: Date.now(),
    nonce: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '').slice(0, 8),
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

async function enroll() {
  const {config, adminToken, ca, adminOrigin} = loadV25Config();
  const outPath = hostRecordPath(config);
  if (fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    const state = await call(adminOrigin, ca, adminToken, 'GET', '/admin/state');
    if (state.devices?.[existing.deviceId]) {
      console.log(JSON.stringify({
        ok: true,
        reused: true,
        deviceId: existing.deviceId,
        record: outPath,
        note: 'Lab host already enrolled. Paste deviceId into PWA G3, start bind, then: npm run r558:lab-host -- watch',
        PRODUCTION_E2E_SUCCESS: false,
      }, null, 2));
      return existing;
    }
  }

  const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const der = publicKey.export({type: 'spki', format: 'der'});
  const publicKeyB64 = der.toString('base64');
  const deviceId = createHash('sha256').update(der).digest('hex');
  const privateKeyPem = privateKey.export({type: 'pkcs8', format: 'pem'});

  const {code} = await call(adminOrigin, ca, adminToken, 'POST', '/admin/pairings', {noExpiry: true});
  const proof = {code, action: 'enroll', publicKey: publicKeyB64};
  const payload = Buffer.from(JSON.stringify(proof)).toString('base64');
  const signature = sign('sha256', Buffer.from(payload, 'base64'), privateKey).toString('base64');
  const enrolled = await call(adminOrigin, ca, adminToken, 'POST', '/enroll', {
    code, publicKey: publicKeyB64, payload, signature,
  });
  if (enrolled.deviceId !== deviceId) throw Error('deviceId mismatch after enroll');

  const record = {
    kind: 'R558_LAB_HOST_DEVICE',
    deviceId,
    publicKey: publicKeyB64,
    privateKeyPem,
    enrolledAt: new Date().toISOString(),
    note: 'Windows lab host — holder approval only for this deviceId; not production wallet custody',
    PRODUCTION_E2E_SUCCESS: false,
  };
  const acl = defaultAcl();
  writePrivateFileExclusive({
    dir: path.dirname(outPath),
    fileName: path.basename(outPath),
    text: JSON.stringify(record, null, 2) + '\n',
    acl,
    repoRoot,
  });
  acl.restrict(outPath);
  console.log(JSON.stringify({
    ok: true,
    enrolled: true,
    deviceId,
    record: outPath,
    next: [
      'PWA: Owner 登录后把 deviceId 填入 G3（或 G5 清单选中）',
      '点击「发起绑定」',
      '本机执行: npm run r558:lab-host -- watch   （对本机 lab host 明确批准）',
      '再点「提交绑定」',
      '然后为本账户做独立 KeyVault InitializeOnly',
    ],
    PRODUCTION_E2E_SUCCESS: false,
  }, null, 2));
  return record;
}

function loadRecord(config) {
  const p = hostRecordPath(config);
  if (!fs.existsSync(p)) throw Error('No lab host record — run: node scripts/r558-lab-host-device.mjs enroll');
  return {path: p, record: JSON.parse(fs.readFileSync(p, 'utf8'))};
}

async function status() {
  const {config, adminToken, ca, adminOrigin} = loadV25Config();
  const {path: recordPath, record} = loadRecord(config);
  const state = await call(adminOrigin, ca, adminToken, 'GET', '/admin/state');
  const onRelay = Boolean(state.devices?.[record.deviceId]);
  console.log(JSON.stringify({
    deviceId: record.deviceId,
    record: recordPath,
    onRelay,
    PRODUCTION_E2E_SUCCESS: false,
  }, null, 2));
}

async function approveOnce({watch = false} = {}) {
  const {config, adminToken, ca, adminOrigin} = loadV25Config();
  const {record} = loadRecord(config);
  const deadline = Date.now() + (watch ? 15 * 60_000 : 15_000);
  let approved = 0;
  let transientFailures = 0;
  do {
    try {
      const poll = await call(
        adminOrigin, ca, adminToken, 'POST', '/device/approval/poll',
        deviceSigned(adminOrigin, ca, record, '/device/approval/poll'),
      );
      const row = poll.approval;
      if (row) {
        const approval = approveRow(record, row);
        const result = await call(
          adminOrigin, ca, adminToken, 'POST', '/device/approval/result',
          deviceSigned(adminOrigin, ca, record, '/device/approval/result', {
            approvalId: row.id,
            approval,
          }),
        );
        approved += 1;
        console.log(JSON.stringify({
          approved: true,
          purpose: row.plan?.purpose || null,
          workflowId: row.workflowId,
          ownerAddress: row.plan?.walletAddress || row.ownerAddress,
          planHash: row.planHash,
          result,
          PRODUCTION_E2E_SUCCESS: false,
        }, null, 2));
        if (!watch) return;
      } else if (!watch) {
        console.log(JSON.stringify({
          approved: false,
          reason: 'NO_PENDING_APPROVAL',
          deviceId: record.deviceId,
          hint: '先在 PWA 对该 deviceId 点「发起绑定」，再跑 approve-once / watch',
          PRODUCTION_E2E_SUCCESS: false,
        }, null, 2));
        return;
      } else {
        process.stdout.write('.');
        await new Promise((r) => setTimeout(r, 1500));
      }
      transientFailures = 0;
    } catch (e) {
      if (!watch || !isTransientRelayError(e)) throw e;
      transientFailures += 1;
      const waitMs = Math.min(transientBackoffMs(transientFailures), Math.max(0, deadline - Date.now()));
      console.error(`\n[relay unavailable #${transientFailures}] ${e.status ? 'HTTP ' + e.status : e.code}: ${e.message} — retrying in ${Math.round(waitMs / 1000)}s`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  } while (Date.now() < deadline);
  if (watch) {
    console.log(JSON.stringify({
      watchEnded: true,
      approvedCount: approved,
      PRODUCTION_E2E_SUCCESS: false,
    }, null, 2));
  }
}

if (cmd === 'enroll') await enroll();
else if (cmd === 'status') await status();
else if (cmd === 'approve-once') await approveOnce({watch: false});
else if (cmd === 'watch') {
  console.error('R558 lab host watching for DeviceApproval / DEVICE_OWNER_BINDING (15 min)…');
  await approveOnce({watch: true});
} else {
  console.error('Usage: r558-lab-host-device.mjs enroll|status|approve-once|watch');
  process.exit(2);
}
