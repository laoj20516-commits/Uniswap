/**
 * F01 / AT06 — server restart persistence defensive validation.
 * Isolated HTTPS process recycle + optional live stack:restart of SyncNode data home.
 * Does NOT flip DEVICE_TRUST_VERIFIED / FINAL_RELEASE. Synthetic lab keys only.
 */
import {createHash, randomBytes, randomUUID, sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createApp} from '../../syncnode-v2.4/server/app.mjs';
import {createV25App} from '../../syncnode-v2.4/server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../../syncnode-v2.4/server/v24-approval-client.mjs';
import {
  persistDeviceOwners,
  startV24DeviceOwnerAutobind,
} from '../../syncnode-v2.4/server/v24-device-owner-autobind.mjs';
import {harness, A, B, KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {
  createDeviceApprovalGate,
  createV24DeviceRegistry,
} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';

const require = createRequire(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../syncnode-v2.4/package.json'),
);
const selfsigned = require('selfsigned');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v24Root = path.resolve(root, '../syncnode-v2.4');
const evidenceDir = path.join(root, 'evidence', 'at-defense');
const LIVE_CONFIG = path.join(
  process.env.LOCALAPPDATA || process.env.HOME || os.homedir(),
  'SyncNode',
  'v25',
  'v25.local.json',
);

/** Isolate workflow artifact paths without importing node:test. */
function isolateArtifacts() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at06-artifacts-'));
  const previous = new Map();
  const locations = {
    R564_EVIDENCE: 'evidence',
    SYNCNODE_R548_STORE: 'r548.json',
    R546_SHORTCUTS_STORE: 'r546.json',
    SYNCNODE_ICTRL_ANNOUNCE_STORE: 'announcements.json',
  };
  for (const [name, file] of Object.entries(locations)) {
    previous.set(name, process.env[name]);
    process.env[name] = path.join(dir, file);
  }
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    fs.rmSync(dir, {recursive: true, force: true});
  };
}

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function snapshotLiveConfig() {
  if (!fs.existsSync(LIVE_CONFIG)) {
    return {present: false, path: LIVE_CONFIG};
  }
  const cfg = JSON.parse(fs.readFileSync(LIVE_CONFIG, 'utf8').replace(/^\uFEFF/, ''));
  const owners = cfg.v24DeviceOwners && typeof cfg.v24DeviceOwners === 'object'
    ? cfg.v24DeviceOwners
    : {};
  const unbound = Array.isArray(cfg.v24DeviceUnbound) ? cfg.v24DeviceUnbound : [];
  return {
    present: true,
    path: LIVE_CONFIG,
    sha256: sha256File(LIVE_CONFIG),
    ownerDeviceCount: Object.keys(owners).length,
    unboundCount: unbound.length,
    ownerDeviceIdsPreview: Object.keys(owners).slice(0, 3).map((id) => `${id.slice(0, 8)}…`),
  };
}

async function listenHttps(handler, cert) {
  const s = https.createServer({key: cert.private, cert: cert.cert}, handler);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return s;
}

function closeServer(s) {
  return new Promise((resolve) => {
    try {
      s.closeAllConnections?.();
    } catch {
      /* ignore */
    }
    s.close(() => resolve());
  });
}

/** Match device-binding-http: Origin always web origin; base URL may be relay. */
function makeCall(webOrigin, cert) {
  return (base, method, url, body, token) =>
    new Promise((resolve, reject) => {
      const q = https.request(
        new URL(url, base),
        {
          method,
          ca: cert.cert,
          headers: {
            origin: webOrigin,
            'content-type': 'application/json',
            ...(token ? {authorization: `Bearer ${token}`} : {}),
          },
        },
        (r) => {
          let text = '';
          r.on('data', (b) => (text += b));
          r.on('end', () => {
            let json = null;
            try {
              json = text ? JSON.parse(text) : null;
            } catch {
              json = {raw: text.slice(0, 200)};
            }
            resolve({status: r.statusCode, body: json});
          });
        },
      );
      q.on('error', reject);
      q.end(body === undefined ? undefined : JSON.stringify(body));
    });
}

function chainAsFactory(account) {
  return (owner) =>
    Object.assign(account, {
      address: owner,
      owner_permission: {
        ...account.owner_permission,
        keys: [{address: owner, weight: 1}],
      },
      active_permission: account.active_permission.map((p) => ({
        ...p,
        keys: [{address: owner, weight: 1}],
      })),
    });
}

async function runIsolatedProcessRecycle() {
  const restoreArtifacts = isolateArtifacts();
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at06-restart-'));
  const device = pairedDevice(dir);
  const adminToken = randomBytes(32).toString('base64url');
  const cert = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [{name: 'subjectAltName', altNames: [{type: 2, value: 'localhost'}]}],
  });

  const walletA = base58FromHex41(A);
  const walletB = base58FromHex41(B);
  const deviceOwners = {[device.deviceId]: [walletA]};
  const unboundDevices = [];
  const configPath = path.join(dir, 'v25.local.json');
  fs.writeFileSync(configPath, `${JSON.stringify({v24DeviceOwners: deviceOwners}, null, 4)}\n`);

  try {
    const relay = await listenHttps(createApp({dir, adminToken, pollMs: 1}), cert);
    const web1 = await listenHttps(undefined, cert);
    const relayOrigin = `https://localhost:${relay.address().port}`;
    const origin1 = `https://localhost:${web1.address().port}`;
    const call = makeCall(origin1, cert);

    const registry = createV24DeviceRegistry({stateFile: device.stateFile});
    const deviceGate = createDeviceApprovalGate({registry, deviceOwners, requireBinding: true});
    const h = harness({deviceGate});
    const chainAs = chainAsFactory(h.account);
    const login = async (owner, key, chainFn) => {
      chainFn(owner);
      const c = (await call(origin1, 'POST', '/api/session/challenge', {owner})).body;
      const r = await call(origin1, 'POST', '/api/session', {
        id: c.id,
        signatures: [await Trx.signMessageV2(c.message, key)],
      });
      if (r.status !== 200) throw new Error(`login ${r.status} ${JSON.stringify(r.body)}`);
      return r.body.token;
    };
    const signed = (payload) => {
      const data = Buffer.from(JSON.stringify(payload));
      return {
        deviceId: device.deviceId,
        payload: data.toString('base64'),
        signature: sign('sha256', data, device.privateKey).toString('base64'),
      };
    };
    const envelopeFor = (action) => ({
      deviceId: device.deviceId,
      action,
      timestamp: Date.now(),
      nonce: randomUUID(),
    });
    const pollRelay = async () =>
      (await call(relayOrigin, 'POST', '/device/approval/poll', signed(envelopeFor('/device/approval/poll'))))
        .body?.approval || null;

    web1.on(
      'request',
      createV25App({
        engine: h.engine,
        services: h.services,
        origin: origin1,
        approvalRelay: createV24ApprovalClient({origin: relayOrigin, ca: cert.cert, adminToken}),
        deviceOwners,
        unboundDevices,
        deviceRegistry: registry,
        deviceGate,
        now: () => Date.now(),
        persistDeviceOwners: (map, unbound) => persistDeviceOwners(configPath, map, unbound),
      }),
    );

    const tokenB = await login(B, KEY_B, chainAs);
    const options = await call(origin1, 'POST', '/api/device-binding/options', {deviceId: device.deviceId}, tokenB);
    push('AT06-01_BindOptions', options.status === 200, {
      status: options.status,
      purpose: options.body?.plan?.purpose,
    });

    const row = await pollRelay();
    push('AT06-02_RelayPending', Boolean(row?.id), {approvalIdPreview: row?.id?.slice?.(0, 8)});
    if (row) {
      const approval = device.approve(
        {plan: row.plan, planHash: row.planHash},
        {workflowId: row.workflowId, nonce: row.nonce, expiresAt: row.expiresAt},
      );
      const accepted = await call(relayOrigin, 'POST', '/device/approval/result', signed({
        ...envelopeFor('/device/approval/result'),
        approvalId: row.id,
        approval,
      }));
      push('AT06-03_PhoneApprove', accepted.status === 200, {status: accepted.status});
      chainAs(B);
      const committed = await call(
        origin1,
        'POST',
        `/api/device-binding/${options.body.bindingId}/commit`,
        {deviceRequestId: row.id},
        tokenB,
      );
      push('AT06-04_CommitPersist', committed.status === 200, {
        status: committed.status,
        ownerCount: committed.body?.ownerCount,
      });
    } else {
      push('AT06-03_PhoneApprove', false, {error: 'no relay approval'});
      push('AT06-04_CommitPersist', false, {error: 'skipped'});
    }

    const beforeRestart = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    push(
      'AT06-05_DiskHasBothOwners',
      Array.isArray(beforeRestart.v24DeviceOwners?.[device.deviceId])
        && beforeRestart.v24DeviceOwners[device.deviceId].includes(walletA)
        && beforeRestart.v24DeviceOwners[device.deviceId].includes(walletB),
      {owners: beforeRestart.v24DeviceOwners?.[device.deviceId]},
    );

    const unboundId = 'ef'.repeat(32);
    persistDeviceOwners(configPath, beforeRestart.v24DeviceOwners, [unboundId]);

    h.store.close();
    await closeServer(web1);
    await closeServer(relay);

    const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const reloadedOwners = {...saved.v24DeviceOwners};
    const reloadedUnbound = [...(saved.v24DeviceUnbound || [])];
    const registry2 = createV24DeviceRegistry({stateFile: device.stateFile});
    const gate2 = createDeviceApprovalGate({
      registry: registry2,
      deviceOwners: reloadedOwners,
      requireBinding: true,
    });

    push(
      'AT06-06_ReloadOwnersFromDisk',
      Array.isArray(reloadedOwners[device.deviceId]) && reloadedOwners[device.deviceId].length === 2,
      {owners: reloadedOwners[device.deviceId]},
    );

    const planA = {id: 'wf-restart-a', walletAddress: A, expiresAt: Date.now() + 120_000};
    const approvalA = device.approve(
      {plan: planA, planHash: digest(planA)},
      {workflowId: planA.id, expiresAt: planA.expiresAt},
    );
    let boundOk = false;
    try {
      await gate2.verify(planA, approvalA);
      boundOk = true;
    } catch {
      boundOk = false;
    }
    push('AT06-07_BoundStillVerifiesAfterRestart', boundOk === true);

    const planUnbound = {id: 'wf-unbound', walletAddress: B, expiresAt: Date.now() + 120_000};
    const gateEmpty = createDeviceApprovalGate({
      registry: registry2,
      deviceOwners: {},
      requireBinding: true,
    });
    let unboundRejected = false;
    try {
      await gateEmpty.verify(
        planUnbound,
        device.approve(
          {plan: planUnbound, planHash: digest(planUnbound)},
          {workflowId: planUnbound.id, expiresAt: planUnbound.expiresAt},
        ),
      );
    } catch (e) {
      unboundRejected =
        e?.code === 'DEVICE_OWNER_NOT_BOUND' || /NOT_BOUND|REJECTED/i.test(String(e?.code || e?.message));
    }
    push('AT06-08_UnboundStillRejected', unboundRejected === true);

    const logs = [];
    const ownersCopy = {...reloadedOwners};
    const ctl = startV24DeviceOwnerAutobind({
      stateFile: device.stateFile,
      deviceOwners: ownersCopy,
      unboundDevices: reloadedUnbound,
      configPath,
      resolveOwnerHex41: () => B,
      intervalMs: 60_000,
      log: (m) => logs.push(m),
    });
    const state = JSON.parse(fs.readFileSync(device.stateFile, 'utf8'));
    state.devices = state.devices || {};
    state.devices[unboundId] = {deviceId: unboundId, note: 'tombstone-probe'};
    fs.writeFileSync(device.stateFile, `${JSON.stringify(state)}\n`);
    ctl.flush();
    ctl.close();
    push(
      'AT06-09_AutobindSkipsTombstone',
      !Object.hasOwn(ownersCopy, unboundId) && reloadedUnbound.includes(unboundId),
      {logs: logs.slice(0, 3), unbound: reloadedUnbound},
    );

    const relay2 = await listenHttps(createApp({dir, adminToken, pollMs: 1}), cert);
    const web2 = await listenHttps(undefined, cert);
    const origin2 = `https://localhost:${web2.address().port}`;
    const relayOrigin2 = `https://localhost:${relay2.address().port}`;
    const call2 = makeCall(origin2, cert);
    const registry3 = createV24DeviceRegistry({stateFile: device.stateFile});
    const gate3 = createDeviceApprovalGate({
      registry: registry3,
      deviceOwners: reloadedOwners,
      requireBinding: true,
    });
    const h2 = harness({deviceGate: gate3});
    const chainAs2 = chainAsFactory(h2.account);
    web2.on(
      'request',
      createV25App({
        engine: h2.engine,
        services: h2.services,
        origin: origin2,
        approvalRelay: createV24ApprovalClient({origin: relayOrigin2, ca: cert.cert, adminToken}),
        deviceOwners: reloadedOwners,
        unboundDevices: reloadedUnbound,
        deviceRegistry: registry3,
        deviceGate: gate3,
        now: () => Date.now(),
        persistDeviceOwners: (map, unbound) => persistDeviceOwners(configPath, map, unbound),
      }),
    );

    chainAs2(B);
    const c2 = (await call2(origin2, 'POST', '/api/session/challenge', {owner: B})).body;
    const login2 = await call2(origin2, 'POST', '/api/session', {
      id: c2.id,
      signatures: [await Trx.signMessageV2(c2.message, KEY_B)],
    });
    if (login2.status !== 200) {
      throw new Error(`login2 ${login2.status} ${JSON.stringify(login2.body)}`);
    }
    const tokenB2 = login2.body.token;
    const handoff = await call2(origin2, 'GET', '/api/owner-migration/handoff-status', undefined, tokenB2);
    push(
      'AT06-10_HandoffBoundAfterRecycle',
      handoff.status === 200
        && Number(handoff.body?.boundDeviceCount) >= 1
        && handoff.body?.DEVICE_TRUST_VERIFIED !== true,
      {
        status: handoff.status,
        boundDeviceCount: handoff.body?.boundDeviceCount,
        DEVICE_TRUST_STATUS: handoff.body?.DEVICE_TRUST_STATUS,
        DEVICE_TRUST_VERIFIED: handoff.body?.DEVICE_TRUST_VERIFIED,
      },
    );
    const unpaired = await call2(
      origin2,
      'POST',
      '/api/device-binding/options',
      {deviceId: 'ab'.repeat(32)},
      tokenB2,
    );
    // Defense: unpaired / inconsistent device must not get a successful bind options plan.
    const unpairedRefused =
      unpaired.status >= 400
      && unpaired.status !== 200
      && [
        'DEVICE_NOT_PAIRED',
        'DEVICE_TRUST_INCONSISTENT',
        'DEVICE_ID_INVALID',
        'DEVICE_APPROVAL_REQUIRED',
      ].includes(String(unpaired.body?.code || ''));
    push(
      'AT06-11_UnpairedStillRejectedAfterRecycle',
      unpairedRefused,
      {status: unpaired.status, code: unpaired.body?.code},
    );

    h2.store.close();
    await closeServer(web2);
    await closeServer(relay2);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
    restoreArtifacts();
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    mode: 'ISOLATED_HTTPS_PROCESS_RECYCLE',
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    ok: failed.length === 0,
  };
}

function runLiveStackRestart() {
  const before = snapshotLiveConfig();
  if (!before.present) {
    return {
      mode: 'LIVE_STACK_RESTART',
      ok: false,
      skipped: false,
      error: 'LIVE_V25_CONFIG_MISSING',
      before,
    };
  }
  const restart = spawnSync('npm', ['run', 'stack:restart'], {
    cwd: v24Root,
    encoding: 'utf8',
    shell: true,
    timeout: 180_000,
  });
  spawnSync(process.execPath, ['-e', 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5000)'], {
    encoding: 'utf8',
  });
  const after = snapshotLiveConfig();
  const ownersMatch = before.ownerDeviceCount === after.ownerDeviceCount;
  const shaMatch = before.sha256 === after.sha256;
  const r52 = spawnSync('curl.exe', ['-sk', '--max-time', '8', 'https://127.0.0.1:8785/api/r52/status'], {
    encoding: 'utf8',
  });
  let r52Json = null;
  try {
    r52Json = JSON.parse(r52.stdout || '{}');
  } catch {
    r52Json = {raw: (r52.stdout || '').slice(0, 200)};
  }
  return {
    mode: 'LIVE_STACK_RESTART',
    ok:
      restart.status === 0
      && after.present
      && ownersMatch
      && r52Json?.enabled === true
      && r52Json?.broadcastEnabled === false,
    restartExit: restart.status,
    restartStderrTail: (restart.stderr || '').slice(-400),
    before,
    after,
    ownersCountUnchanged: ownersMatch,
    configShaUnchanged: shaMatch,
    note: shaMatch
      ? 'v25.local.json unchanged across restart (expected if no writes)'
      : 'v25.local.json hash changed — inspect if unexpected writes occurred',
    r52: r52Json,
  };
}

fs.mkdirSync(evidenceDir, {recursive: true});

console.error('[AT06] isolated HTTPS process recycle…');
const isolated = await runIsolatedProcessRecycle();
console.error(`[AT06] isolated ${isolated.passed}/${isolated.total} failed=${isolated.failed.join(',') || 'none'}`);

console.error('[AT06] live stack:restart + config persistence…');
const live = runLiveStackRestart();
console.error(`[AT06] live ok=${live.ok} ownersMatch=${live.ownersCountUnchanged} r52=${live.r52?.enabled}`);

const report = {
  id: 'AT06-SERVER-RESTART',
  generatedAt: new Date().toISOString(),
  FIELD_BASELINE: 'SyncNode R5.48 + V2.5 — FIELD VALIDATION BASELINE',
  FEATURE_EXPANSION_THIS_ROUND: false,
  isolated,
  live,
  AT06:
    isolated.ok && live.ok
      ? 'REPORTED_PASS'
      : isolated.ok && !live.ok
        ? 'REPORTED_PASS_ISOLATED_LIVE_INCOMPLETE'
        : 'FAILED',
  AT_INDEPENDENT_VERIFIED: false,
  DEVICE_TRUST_VERIFIED: false,
  ACCOUNT_KEYVAULT_CONFIGURED: false,
  DEVICE_APPROVAL_REQUIRED: true,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  REAL_WALLET_KEY_IMPORT: false,
  note: 'Isolated recycle + live stack restart evidence. Independent sign-off still required (0/16).',
};

const outPath = path.join(evidenceDir, 'AT06-SERVER-RESTART-CHECK.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (!isolated.ok) process.exitCode = 1;
