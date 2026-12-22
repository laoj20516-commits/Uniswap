#!/usr/bin/env node
/**
 * R5.58 unified single-session runner — one unlock, one enroll, one bind.
 *
 * Eliminates duplicate: separate session probe, enroll, 15‑min watch, labs×N,
 * bind-auto re-unlock, playwright re-labs.
 *
 *   npm run r558:run              # session → bind (inline approve-once)
 *   npm run r558:run -- --labs    # + Bypass crypto/JOSE labs once
 *   npm run r558:run -- --ui      # same session → Playwright UI bind
 *   npm run r558:run -- --labs --with-p07 --ui
 *
 * No watch loop. DeviceApproval still explicit lab-host signature.
 * PRODUCTION_E2E_SUCCESS stays false.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {acquireOwnerSession} from './r558-owner-session.mjs';
import {loadV25, ensureLabHost, bindLabHostDevice} from './r558-bind-core.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bypass = path.resolve(pkg, '../SyncNode-Bypass-Security-Lab-v1.0');
const args = new Set(process.argv.slice(2));
const wantLabs = args.has('--labs');
const wantP07 = args.has('--with-p07');
const wantUi = args.has('--ui');

function lastJson(text) {
  const chunk = (text || '').trim().split(/\n(?=\{)/).pop();
  try { return JSON.parse(chunk); } catch { return null; }
}

function runNode(script, cwd, env = process.env) {
  return spawnSync(process.execPath, [script], {
    cwd,
    encoding: 'utf8',
    env,
    maxBuffer: 32 * 1024 * 1024,
  });
}

async function main() {
  const steps = [];
  const {config, ca, v25Origin, relayOrigin, adminToken} = loadV25();

  if (wantP07) {
    const p07 = runNode(path.join(bypass, 'tools', 'run_playwright_security.mjs'), bypass);
    const ok = p07.status === 0;
    steps.push({id: 'P07', ok});
    if (p07.stdout) process.stdout.write(p07.stdout.endsWith('\n') ? p07.stdout : p07.stdout + '\n');
    if (!ok) throw Error('P07 failed');
  }

  if (wantLabs || wantUi) {
    for (const lab of ['r558-device-approval-lab.mjs', 'r558-evidence-jose.mjs']) {
      const pre = runNode(path.join(bypass, 'web', lab), path.join(bypass, 'web'));
      const pj = lastJson(pre.stdout);
      const ok = pre.status === 0 && pj?.ok === true;
      steps.push({id: lab, ok});
      if (pre.stdout) process.stdout.write(pre.stdout.endsWith('\n') ? pre.stdout : pre.stdout + '\n');
      if (!ok) throw Error('lab failed: ' + lab);
    }
  }

  // One lab-host enroll (reuse file if present) — never a parallel watch.
  const host = ensureLabHost(config);
  steps.push({id: 'lab_host', ok: Boolean(host.deviceId), deviceId: host.deviceId});

  // One Owner session for THIS target (default TZGYY) — never unlock a foreign vault to fake PASS.
  const session = await acquireOwnerSession({v25Origin, ca, config});
  steps.push({
    id: 'owner_session',
    ok: Boolean(session.token),
    method: session.method,
    targetOwner: session.target?.base58 || session.ownerBase58,
    owner: session.ownerBase58 || session.owner,
  });

  let bind;
  if (wantUi) {
    const env = {
      ...process.env,
      R558_SESSION_TOKEN: session.token,
      R558_OWNER_ADDRESS: session.ownerBase58 || session.owner || '',
      R558_TARGET_OWNER: session.target?.base58 || session.ownerBase58 || '',
      R558_SKIP_LABS: '1',
      PLAYWRIGHT_BROWSERS_PATH:
        process.env.PLAYWRIGHT_BROWSERS_PATH
        || path.join('C:\\SyncNode-Bypass-Lab-backup', 'pw-browsers'),
    };
    const ui = runNode(path.join(pkg, 'scripts', 'r558-playwright-bind.mjs'), pkg, env);
    if (ui.stdout) process.stdout.write(ui.stdout.endsWith('\n') ? ui.stdout : ui.stdout + '\n');
    if (ui.stderr) process.stderr.write(ui.stderr);
    bind = lastJson(ui.stdout) || {ok: ui.status === 0};
    steps.push({id: 'playwright_bind', ok: ui.status === 0 && bind?.ok !== false});
    if (ui.status !== 0) throw Error('playwright bind failed');
  } else {
    bind = await bindLabHostDevice({
      config, ca, v25Origin, relayOrigin, adminToken, session, host,
    });
    steps.push({
      id: 'bind',
      ok: bind.ok === true,
      alreadyBound: bind.alreadyBound === true,
      boundDeviceCount: bind.boundDeviceCount,
    });
  }

  const report = {
    ok: steps.every((s) => s.ok),
    unified: true,
    mode: wantUi ? 'playwright-ui' : 'api',
    labs: wantLabs || wantUi,
    withP07: wantP07,
    steps,
    bind,
    note: 'Single session: one unlock, one enroll, inline approve-once (no watch); no duplicate labs unless --labs/--ui',
    PRODUCTION_E2E_SUCCESS: false,
  };

  const evidenceDir = path.join(bypass, 'evidence', 'f01-archive');
  fs.mkdirSync(evidenceDir, {recursive: true});
  fs.writeFileSync(
    path.join(evidenceDir, 'r558-unified-run.json'),
    JSON.stringify(report, null, 2),
  );

  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}

main().catch((e) => {
  console.log(JSON.stringify({
    ok: false,
    unified: true,
    error: e.message,
    PRODUCTION_E2E_SUCCESS: false,
  }, null, 2));
  process.exit(1);
});
