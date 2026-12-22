#!/usr/bin/env node
/**
 * R5.58 Playwright bind — structured like Bypass Lab playwright-security.mjs
 * (cases[].id/ok, passed/total) + webauthn-lab negatives + jose evidence.
 *
 * Uses getByTestId on G3 controls. Lab-host DeviceApproval is explicit (not skipped).
 * PRODUCTION_E2E_SUCCESS stays false.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {acquireOwnerSession, httpCall as sessionHttp} from './r558-owner-session.mjs';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bypassWeb = path.resolve(pkg, '../SyncNode-Bypass-Security-Lab-v1.0/web');
const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH
  || path.join('C:\\SyncNode-Bypass-Lab-backup', 'pw-browsers');
process.env.PLAYWRIGHT_BROWSERS_PATH = browsersPath;

const cases = [];
const check = (id, ok, detail = null) => {
  cases.push({id, ok: ok === true, ...(detail ? {detail} : {})});
};

function ensurePlaywright() {
  const marker = path.join(bypassWeb, 'node_modules', 'playwright');
  if (!fs.existsSync(marker)) {
    const inst = spawnSync(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['install', '--no-save', '--no-package-lock', 'playwright@1.66.0'],
      {cwd: bypassWeb, encoding: 'utf8', shell: process.platform === 'win32'},
    );
    if (inst.status !== 0) throw Error('playwright npm install failed');
  }
  const br = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['playwright', 'install', 'chromium'],
    {cwd: bypassWeb, encoding: 'utf8', shell: process.platform === 'win32', env: process.env},
  );
  if (br.status !== 0) throw Error('playwright install chromium failed');
}

function runNode(script) {
  return spawnSync(process.execPath, [script], {
    cwd: path.dirname(script),
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 16 * 1024 * 1024,
  });
}

function parseJsonOut(proc) {
  try {
    return JSON.parse((proc.stdout || '').trim().split(/\n(?=\{)/).pop());
  } catch {
    return {ok: false, parseError: true, raw: (proc.stdout || proc.stderr || '').slice(-500)};
  }
}

function loadConfig() {
  const cfgPath = process.env.V25_CONFIG
    || path.join(process.env.LOCALAPPDATA || '', 'SyncNode', 'v25', 'v25.local.json');
  const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
  return {
    config,
    ca: fs.readFileSync(config.v24ApprovalRelay.caFile || path.join(pkg, 'certs', 'cert.pem')),
  };
}

const httpCall = sessionHttp;

async function ownerSession(v25Origin, ca, config) {
  const s = await acquireOwnerSession({v25Origin, ca, config});
  return {
    token: s.token,
    address: s.ownerBase58 || s.owner,
    method: s.method,
  };
}

async function run() {
  const skipLabs = process.env.R558_SKIP_LABS === '1';
  // --- Preflight labs (skipped when parent r558:run already ran them) ---
  if (!skipLabs) {
    const approvalLab = runNode(path.join(bypassWeb, 'r558-device-approval-lab.mjs'));
    const approvalJson = parseJsonOut(approvalLab);
    check('device_approval_crypto_lab', approvalLab.status === 0 && approvalJson.ok === true, {
      passed: approvalJson.cases?.filter((c) => c.pass).length,
      total: approvalJson.cases?.length,
    });

    const joseLab = runNode(path.join(bypassWeb, 'r558-evidence-jose.mjs'));
    const joseJson = parseJsonOut(joseLab);
    check('evidence_jose_lab', joseLab.status === 0 && joseJson.ok === true && joseJson.forgedRejected === true);
  } else {
    check('device_approval_crypto_lab', true, {skipped: true, reason: 'R558_SKIP_LABS'});
    check('evidence_jose_lab', true, {skipped: true, reason: 'R558_SKIP_LABS'});
  }

  ensurePlaywright();
  const {config, ca} = loadConfig();
  const publicOrigin = (process.env.V25_PUBLIC_ORIGIN || config.origin).replace(/\/$/, '');
  const v25Origin = (process.env.V25_ORIGIN || publicOrigin).replace(/\/$/, '');

  // Enroll only if missing — r558:run already ensured host.
  spawnSync(process.execPath, [path.join(pkg, 'scripts', 'r558-lab-host-device.mjs'), 'enroll'], {
    cwd: pkg, encoding: 'utf8', env: process.env,
  });

  let session;
  try {
    session = await ownerSession(v25Origin, ca, config);
    check('owner_session', Boolean(session.token), {method: session.method});
  } catch (e) {
    check('owner_session', false, {error: e.message});
    const report = finishReport();
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }

  const require = createRequire(path.join(bypassWeb, 'package.json'));
  const {chromium} = require(path.join(bypassWeb, 'node_modules', 'playwright'));

  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const page = await browser.newPage({ignoreHTTPSErrors: true});
    const url = `${publicOrigin}/pwa/tronlink-migration-ready.html?rev=r558-lab-bind&labBind=1`;
    await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 60_000});
    await page.waitForFunction(() => window.__r548ModuleReady === true && window.__r558LabBind, null, {
      timeout: 60_000,
    });
    check('lab_hook_present', true);

    // Stay on SyncNode origin (playwright-security stays_on_lab_origin)
    check('stays_on_syncnode_origin', page.url().startsWith(publicOrigin));

    await page.evaluate(
      ({token, address}) => window.__r558LabBind.applyOwnerSession({token, address}),
      session,
    );
    check('session_injected', true);

    await page.evaluate(() => window.__r558LabBind.refreshInventory());
    await page.waitForTimeout(1500);

    // playwright-security style: getByTestId
    const deviceId = (await page.getByTestId('g3-device-id').inputValue()).trim().toLowerCase();
    check('device_id_autofilled', /^[0-9a-f]{64}$/.test(deviceId), {deviceIdPreview: deviceId ? `${deviceId.slice(0, 8)}…` : null});

    // Negative: commit without approval must stay disabled / fail
    const commitDisabled = await page.getByTestId('g3-commit-bind').isDisabled();
    check('commit_disabled_before_start', commitDisabled === true);

    await page.getByTestId('g3-start-bind').click();
    await page.waitForTimeout(2000);
    const pending = await page.evaluate(() => window.__r558LabBind.getPendingBinding());
    check('start_bind_creates_pending', Boolean(pending?.bindingId && pending?.deviceRequestId));

    // Negative: try commit before lab-host approval — server must refuse
    const early = await httpCall(
      v25Origin, ca, 'POST',
      `/api/device-binding/${pending.bindingId}/commit`,
      {deviceRequestId: pending.deviceRequestId},
      session.token,
    );
    check(
      'commit_without_approval_refused',
      early.status === 403 && early.body?.code === 'DEVICE_APPROVAL_REQUIRED',
      {status: early.status, code: early.body?.code},
    );

    const approve = spawnSync(
      process.execPath,
      [path.join(pkg, 'scripts', 'r558-lab-host-device.mjs'), 'approve-once'],
      {cwd: pkg, encoding: 'utf8', env: process.env},
    );
    const approveJson = parseJsonOut(approve);
    check('lab_host_explicit_approval', approve.status === 0 && approveJson.approved === true);

    await page.getByTestId('g3-commit-bind').click();
    await page.waitForTimeout(2500);

    const handoff = await httpCall(
      v25Origin, ca, 'GET', '/api/owner-migration/handoff-status', undefined, session.token,
    );
    check(
      'handoff_bound',
      handoff.status === 200 && handoff.body?.boundDeviceCount >= 1,
      {
        boundDeviceCount: handoff.body?.boundDeviceCount,
        deviceBindingStatus: handoff.body?.deviceBindingStatus,
      },
    );
    check('production_gate_not_claimed', handoff.body?.PRODUCTION_E2E_SUCCESS !== true);

    // No secret lab material leaked into page world (playwright-security no_secret_leak)
    const leak = await page.evaluate(() => globalThis.__R558_LAB_HOST_PRIVATE_KEY__ || globalThis.__BYPASS_LAB_SECRET__);
    check('no_secret_leak', leak === undefined || leak === null);
  } finally {
    if (browser) await browser.close();
  }

  const report = finishReport();
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

function finishReport() {
  const failed = cases.filter((c) => !c.ok);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.ok).length,
    total: cases.length,
    cases,
    playwright: 'chromium',
    browsersPath,
    pattern: 'playwright-security + webauthn-lab + verify-jose',
    note: 'explicit lab-host DeviceApproval; synthetic crypto/jose labs; not real-wallet bypass',
    PRODUCTION_E2E_SUCCESS: false,
  };
}

run().catch((err) => {
  check('runner_exception', false, {error: String(err?.stack || err).slice(0, 400)});
  console.log(JSON.stringify(finishReport(), null, 2));
  process.exit(1);
});
