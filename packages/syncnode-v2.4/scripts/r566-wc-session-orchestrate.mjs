/**
 * WC session automation entry.
 *
 * print-url (default): createPair → open desktop QR → clipboard phoneHref →
 *   wait until phone TronLink/PWA connects (status=connected). That is the
 *   automated "扫码等待" — not a no-op print.
 *
 * --autorun: after active URI, arm-flag + r564:wc-session-taps
 * --no-open / --no-wait: opt out of browser open or connect wait
 *
 * Does not claim PRODUCTION_E2E_SUCCESS.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorkflowAutorunUrl } from '../web/v25/workflow-autorun.mjs';
import {
  buildPhoneBridgeHref,
  buildPhoneWcHref,
  buildTronLinkOpenDappHref,
  buildWatchHref,
} from '../automation/r566/wc-session-urls.mjs';

export {
  buildPhoneBridgeHref,
  buildPhoneWcHref,
  buildTronLinkOpenDappHref,
  buildWatchHref,
};

const OPERATOR_FLAG_WC_SESSION = 'I_AUTHORIZE_WC_SESSION_TAPS_UNVERIFIED';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const R564_ROOT = path.join(PKG, 'automation', 'r564-physical');
const URLS_FILE = path.join(R564_ROOT, 'wc-session-last-urls.json');

const workflowOriginRaw =
  (typeof process.env.SYNCNODE_WORKFLOW_ORIGIN === 'string' && process.env.SYNCNODE_WORKFLOW_ORIGIN.trim())
  || 'https://syncnode.tail99c1b6.ts.net:8443/workflow/';

const autorun = process.argv.includes('--autorun');
const skipTaps = process.argv.includes('--skip-taps');
const skipCreate = process.argv.includes('--skip-create');
const noOpen = process.argv.includes('--no-open');
const noWait = process.argv.includes('--no-wait');
/** print-url --keep: recreate pair after connect timeout (pairing-qr-watch style). */
const keepAlive = process.argv.includes('--keep');
/** print-url default: open desktop QR unless --no-open */
const openBrowser = !noOpen;
/** print-url default: block until WC connected unless --no-wait / --autorun */
const waitConnect = !noWait && !autorun;

function siteRootFromWorkflow(workflowPath) {
  try {
    const u = new URL(workflowPath.includes('://') ? workflowPath : `https://${workflowPath}`);
    if (typeof process.env.SYNCNODE_PWA_ORIGIN === 'string' && process.env.SYNCNODE_PWA_ORIGIN.trim()) {
      return new URL(process.env.SYNCNODE_PWA_ORIGIN.trim()).origin;
    }
    return u.origin;
  } catch {
    return 'https://syncnode.tail99c1b6.ts.net:8443';
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function run(command, args, { cwd, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (b) => { stdout += b; process.stdout.write(b); });
    child.stderr.on('data', (b) => { stderr += b; process.stderr.write(b); });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function openHref(href) {
  // Never use `cmd /c start …url?a=1&b=2` — cmd splits on `&` and truncates the URL.
  const child = spawn('powershell', [
    '-NoProfile', '-WindowStyle', 'Hidden', '-Command',
    'Start-Process -FilePath $env:SYNCNODE_OPEN_HREF',
  ], {
    env: { ...process.env, SYNCNODE_OPEN_HREF: href },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

function copyClipboard(text) {
  return new Promise((resolve) => {
    const child = spawn('powershell', [
      '-NoProfile', '-Command',
      'Set-Clipboard -Value $env:SYNCNODE_CLIP',
    ], {
      env: { ...process.env, SYNCNODE_CLIP: text },
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('close', (code) => resolve(code === 0));
    child.on('error', () => resolve(false));
  });
}

async function createServerPair(apiOrigin) {
  const res = await fetch(`${apiOrigin}/api/walletconnect/pair`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'x-syncnode-wc-orchestrate': '1',
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || `CREATE_PAIR_HTTP_${res.status}`);
  }
  if (!data?.pairId || typeof data.uri !== 'string' || !data.uri.startsWith('wc:')) {
    throw new Error('CREATE_PAIR_INVALID_RESPONSE');
  }
  return data;
}

async function publishPhoneHandoff(apiOrigin, body) {
  const res = await fetch(`${apiOrigin}/api/walletconnect/phone-handoff`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'x-syncnode-wc-orchestrate': '1',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.detail || `PHONE_HANDOFF_HTTP_${res.status}`);
  return data;
}

async function getPairStatus(apiOrigin, pairId) {
  const res = await fetch(`${apiOrigin}/api/walletconnect/pair/${encodeURIComponent(pairId)}`, {
    method: 'GET',
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `PAIR_STATUS_HTTP_${res.status}`);
  return data;
}

async function waitForActiveUri(apiOrigin, { timeoutMs = 90_000, pollMs = 1200 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${apiOrigin}/api/walletconnect/active`, {
        method: 'GET',
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.status === 'pairing' && typeof data.uri === 'string' && data.uri.startsWith('wc:')) {
          return data;
        }
      }
    } catch {
      /* retry */
    }
    await sleep(pollMs);
  }
  throw new Error('WAIT_ACTIVE_PAIR_TIMEOUT');
}

/** Wait until phone TronLink/PWA has approved the WC pair (扫码/拉码完成). */
async function waitForPairConnected(apiOrigin, pairId, { timeoutMs = 90_000, pollMs = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await getPairStatus(apiOrigin, pairId);
      if (last.status === 'connected' && last.address) return last;
      if (last.status === 'failed' || last.status === 'closed') {
        throw new Error(last.error || `PAIR_${String(last.status).toUpperCase()}`);
      }
      console.error(`[wc-print] 等待手机扫码/拉码… status=${last.status}`);
    } catch (error) {
      if (String(error?.message || error).startsWith('PAIR_')) throw error;
    }
    await sleep(pollMs);
  }
  throw new Error(`WAIT_CONNECT_TIMEOUT:${last?.status || 'unknown'}`);
}

function ensureWcArmFlag(root) {
  const flagPath = path.join(root, 'operator-approved.flag');
  if (fs.existsSync(flagPath)) {
    const text = fs.readFileSync(flagPath, 'utf8').trim();
    if (text === OPERATOR_FLAG_WC_SESSION) {
      return { ok: true, skipped: true, flag: flagPath };
    }
    throw new Error(`OPERATOR_FLAG_WRONG_KIND:${text.slice(0, 64)}`);
  }
  return null;
}

async function armWcFlag(root) {
  const existing = ensureWcArmFlag(root);
  if (existing) return existing;
  const py = path.join(root, '.venv', 'Scripts', 'python.exe');
  if (!fs.existsSync(py)) throw new Error('R564_VENV_MISSING_RUN_r564_setup');
  const out = await run(py, ['-m', 'controller.site_tools', 'arm-flag', '--kind', 'wc_session', '--root', root], {
    cwd: root,
  });
  if (out.code !== 0) throw new Error(`ARM_FLAG_FAILED:${out.code}`);
  return { ok: true, skipped: false, flag: path.join(root, 'operator-approved.flag') };
}

async function runWcSessionTaps(root) {
  const yaml = path.join(root, 'wc-session-taps.yaml');
  if (!fs.existsSync(yaml)) {
    throw new Error('MISSING_wc-session-taps.yaml_COPY_FROM_EXAMPLE_AFTER_CALIBRATION');
  }
  const ps1 = path.join(root, 'start-wc-session-taps-windows.ps1');
  return run('powershell', ['-ExecutionPolicy', 'Bypass', '-File', ps1], { cwd: root });
}

async function main() {
  const workflowBase = workflowOriginRaw.replace(/\/?$/, '/');
  const apiOrigin = new URL(workflowBase).origin;
  const siteRoot = siteRootFromWorkflow(workflowBase);
  const connectWaitMs = Number(process.env.SYNCNODE_WC_CONNECT_WAIT_MS || 90_000);

  let pair = null;
  if (!skipCreate) {
    console.error(`[wc-print] POST ${apiOrigin}/api/walletconnect/pair …`);
    pair = await createServerPair(apiOrigin);
    console.error(`[wc-print] pairId=${pair.pairId}（已出码，等待手机扫/拉）`);
  }

  const href = buildWorkflowAutorunUrl(workflowBase, 'wc', {
    pairId: pair?.pairId || null,
  });
  const phoneHref = buildPhoneWcHref(siteRoot, workflowBase);
  const watchHref = buildWatchHref(siteRoot, workflowBase);
  const bridgeHref = buildPhoneBridgeHref(siteRoot, workflowBase, phoneHref);
  const tronlinkDappHref = buildTronLinkOpenDappHref(phoneHref);

  if (pair?.pairId) {
    try {
      await publishPhoneHandoff(apiOrigin, {
        phoneHref,
        pairId: pair.pairId,
        watchHref,
        tronlinkDappHref,
        ttlMs: 300_000,
      });
      console.error('[wc-print] 已发布 phone-handoff（Safari wc-watch 可自动跳转）');
    } catch (error) {
      console.error(`[wc-print] phone-handoff 发布失败：${error?.message || error}`);
    }
  }

  const payload = {
    mode: waitConnect ? 'wc-print-wait-connect' : (autorun ? 'wc-autorun' : 'wc'),
    href,
    phoneHref,
    watchHref,
    bridgeHref,
    workflowOrigin: apiOrigin,
    siteRoot,
    pairId: pair?.pairId || null,
    uriPrefix: typeof pair?.uri === 'string' ? `${pair.uri.slice(0, 48)}…` : null,
    openBrowser,
    waitConnect,
    autorun,
    urlsFile: URLS_FILE,
    PRODUCTION_E2E_SUCCESS: false,
    tips: [
      '出码 + 剪贴板 phoneHref + phone-handoff 已发布。',
      'Safari：① 预先打开 watchHref 守望页（autorun 后自动跳转）；或 ② 相机扫桌面 bridgeHref 大码打开 PWA。',
      'autorun 会开桌面 QR + bridge，并舵机点 TronLink 按钮。',
      '不宣称 PRODUCTION_E2E_SUCCESS。',
    ],
  };

  fs.mkdirSync(R564_ROOT, { recursive: true });
  fs.writeFileSync(URLS_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  payload.clipboardPhoneHref = await copyClipboard(phoneHref);

  console.log(JSON.stringify(payload, null, 2));

  if (openBrowser) {
    openHref(href);
    openHref(bridgeHref);
    console.error('[wc-print] 已打开桌面 workflow QR + 手机 PWA bridge 大码');
  }

  if (waitConnect) {
    let attempt = 0;
    let current = pair;
    let currentHref = href;
    let currentPhone = phoneHref;
    let currentBridge = bridgeHref;
    let currentWatch = watchHref;
    for (;;) {
      attempt += 1;
      if (!current?.pairId) {
        console.error('[wc-print] 无 pairId，无法等待连接');
        process.exitCode = 1;
        return;
      }
      try {
        console.error(`[wc-print] 等待连接 attempt=${attempt} pairId=${current.pairId}（≤${connectWaitMs}ms）…`);
        const connected = await waitForPairConnected(apiOrigin, current.pairId, { timeoutMs: connectWaitMs });
        const done = {
          mode: 'wc-print-connected',
          pairId: connected.pairId,
          address: connected.address,
          status: connected.status,
          phoneHref: currentPhone,
          href: currentHref,
          attempts: attempt,
          keepAlive,
          PRODUCTION_E2E_SUCCESS: false,
          tip: 'WalletConnect 已连接。桌面页应继续登录消息签名；需要舵机时再跑 autorun。',
        };
        console.log(JSON.stringify(done, null, 2));
        console.error(`[wc-print] 已连接 ${connected.address}`);
        process.exitCode = 0;
        return;
      } catch (error) {
        console.error(`[wc-print] ${error?.message || error}`);
        console.log(JSON.stringify({
          mode: 'wc-print-wait-failed',
          pairId: current.pairId,
          phoneHref: currentPhone,
          href: currentHref,
          attempt,
          keepAlive,
          error: String(error?.message || error),
          PRODUCTION_E2E_SUCCESS: false,
        }, null, 2));
        if (!keepAlive) {
          process.exitCode = 1;
          return;
        }
        console.error('[wc-print] --keep：重新 createPair + handoff（pairing-qr-watch 风格）…');
        current = await createServerPair(apiOrigin);
        currentHref = buildWorkflowAutorunUrl(workflowBase, 'wc', { pairId: current.pairId });
        currentPhone = buildPhoneWcHref(siteRoot, workflowBase);
        currentWatch = buildWatchHref(siteRoot, workflowBase);
        currentBridge = buildPhoneBridgeHref(siteRoot, workflowBase, currentPhone);
        await publishPhoneHandoff(apiOrigin, {
          phoneHref: currentPhone,
          pairId: current.pairId,
          watchHref: currentWatch,
          tronlinkDappHref: buildTronLinkOpenDappHref(currentPhone),
          ttlMs: 300_000,
        });
        fs.writeFileSync(URLS_FILE, `${JSON.stringify({
          mode: 'wc-print-keep',
          href: currentHref,
          phoneHref: currentPhone,
          watchHref: currentWatch,
          bridgeHref: currentBridge,
          pairId: current.pairId,
          attempt,
          PRODUCTION_E2E_SUCCESS: false,
        }, null, 2)}\n`, 'utf8');
        await copyClipboard(currentPhone);
        if (openBrowser) {
          openHref(currentHref);
          openHref(currentBridge);
        }
      }
    }
  }

  if (!autorun) {
    process.exitCode = 0;
    return;
  }

  const delayMs = Number(process.env.SYNCNODE_WC_TAPS_DELAY_MS || 15_000);
  const waitMs = Number(process.env.SYNCNODE_WC_ACTIVE_WAIT_MS || 90_000);
  const connectAfterMs = Number(process.env.SYNCNODE_WC_CONNECT_WAIT_MS || 90_000);
  const summary = {
    mode: 'wc-autorun',
    href,
    phoneHref,
    watchHref,
    bridgeHref,
    pairId: pair?.pairId || null,
    armed: false,
    tapsCode: null,
    connectedAddress: null,
    PRODUCTION_E2E_SUCCESS: false,
    status: 'RUNNING',
  };
  try {
    console.error('[wc-autorun] Safari：请事先打开 watchHref，或用相机扫 bridge 大码打开 PWA');
    console.error(`[wc-autorun] confirm active pair (≤${waitMs}ms)`);
    const active = await waitForActiveUri(apiOrigin, { timeoutMs: waitMs });
    summary.activePairId = active.pairId;
    console.error(`[wc-autorun] active pair ${active.pairId}`);

    const armed = await armWcFlag(R564_ROOT);
    summary.armed = true;
    summary.armSkipped = armed.skipped === true;
    console.error(`[wc-autorun] arm-flag ${armed.skipped ? 'already present' : 'written'}`);

    if (skipTaps) {
      summary.status = 'ARMED_SKIP_TAPS';
      console.log(JSON.stringify(summary, null, 2));
      process.exitCode = 0;
      return;
    }
    if (Number.isFinite(delayMs) && delayMs > 0) {
      console.error(`[wc-autorun] delay ${delayMs}ms（等 Safari/PWA 拉码 + TronLink 弹层）后舵机…`);
      await sleep(delayMs);
    }
    const taps = await runWcSessionTaps(R564_ROOT);
    summary.tapsCode = taps.code;
    if (taps.code !== 0) {
      summary.status = 'WC_SESSION_TAPS_FAILED';
      console.log(JSON.stringify(summary, null, 2));
      process.exitCode = taps.code;
      return;
    }
    console.error(`[wc-autorun] taps ok；等待 connected（≤${connectAfterMs}ms）…`);
    if (pair?.pairId) {
      const connected = await waitForPairConnected(apiOrigin, pair.pairId, { timeoutMs: connectAfterMs });
      summary.connectedAddress = connected.address;
    }
    summary.status = 'WC_SESSION_AUTORUN_CONNECTED';
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = 0;
  } catch (error) {
    summary.status = 'FAILED';
    summary.error = String(error?.message || error);
    console.error(`[wc-autorun] ${summary.error}`);
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = 1;
  }
}

const isDirectRun = typeof process.argv[1] === 'string'
  && /r566-wc-session-orchestrate\.mjs$/i.test(path.basename(process.argv[1]));
if (isDirectRun) {
  void main();
}
