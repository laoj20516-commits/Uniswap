/**
 * U07 / P09 — OpenBao experimental KV vault for Device Trust Lab.
 * Spawns `bao server -dev`; path-isolated secrets; never flips formal flags.
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_EXE = path.join(root, 'upstream', 'openbao-bin', 'bao.exe');
const ADDR = 'http://127.0.0.1:18200';
const TOKEN = 'dt-lab-root-token';

export function openbaoDoesNotFlipFormal({vaultOk}) {
  return {
    vaultOk: vaultOk === true,
    DEVICE_TRUST_VERIFIED: false,
    note: 'OpenBao experimental KV ≠ formal device trust / approval',
  };
}

async function httpJson(method, urlPath, body) {
  const res = await fetch(`${ADDR}${urlPath}`, {
    method,
    headers: {
      'X-Vault-Token': TOKEN,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = {raw: text.slice(0, 200)};
  }
  return {status: res.status, ok: res.ok, json};
}

function redactSecret(value) {
  if (typeof value !== 'string') return '[redacted]';
  if (value.length <= 4) return '****';
  return `${value.slice(0, 2)}****${value.slice(-2)}`;
}

export async function runOpenBaoLabCases({exe = DEFAULT_EXE} = {}) {
  const cases = [];
  function push(name, pass, detail = {}) {
    // never persist raw secret material in case details
    const safe = {...detail};
    if (safe.secret) safe.secret = redactSecret(String(safe.secret));
    if (safe.data?.secret) safe.data = {...safe.data, secret: redactSecret(String(safe.data.secret))};
    cases.push({name, pass, ...safe});
  }

  if (!fs.existsSync(exe)) {
    return {
      ok: false,
      passed: 0,
      total: 1,
      failed: ['OB00_MissingBinary'],
      cases: [{name: 'OB00_MissingBinary', pass: false, hint: 'npm run u07:acquire'}],
      formalPassAdded: false,
      DEVICE_TRUST_VERIFIED: false,
    };
  }

  const child = spawn(
    exe,
    ['server', '-dev', `-dev-listen-address=127.0.0.1:18200`, `-dev-root-token-id=${TOKEN}`],
    {
      cwd: root,
      env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR},
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );

  let bootLog = '';
  child.stdout?.on('data', (d) => {
    bootLog += d.toString();
  });
  child.stderr?.on('data', (d) => {
    bootLog += d.toString();
  });

  const cleanup = async () => {
    if (!child.killed) {
      child.kill();
      await delay(300);
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }
  };

  try {
    // wait for health
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const h = await fetch(`${ADDR}/v1/sys/health`);
        if (h.ok || h.status === 429 || h.status === 472 || h.status === 473 || h.status === 501) {
          healthy = true;
          break;
        }
      } catch {
        /* retry */
      }
      await delay(250);
    }
    const bootSafe = bootLog
      .slice(-400)
      .replace(/Unseal Key:\s*\S+/gi, 'Unseal Key: [REDACTED]')
      .replace(/Root Token:\s*\S+/gi, 'Root Token: [REDACTED]');
    push('OB01_DevServerHealthy', healthy, {bootTail: bootSafe});
    if (!healthy) {
      await cleanup();
      return {
        ok: false,
        passed: cases.filter((c) => c.pass).length,
        total: cases.length,
        failed: cases.filter((c) => !c.pass).map((c) => c.name),
        cases,
        formalPassAdded: false,
        DEVICE_TRUST_VERIFIED: false,
      };
    }

    // version via CLI
    const {spawnSync} = await import('node:child_process');
    const ver = spawnSync(exe, ['version'], {encoding: 'utf8'});
    push('OB02_BinaryVersion', /Bao\s+v?2\.7\.3/i.test(`${ver.stdout || ''}${ver.stderr || ''}`) || (ver.status === 0 && /2\.7\.3/.test(`${ver.stdout}${ver.stderr}`)), {
      stdout: (ver.stdout || '').trim().slice(0, 200),
    });

    // enable kv-v2 at secret/ (often already enabled in -dev)
    const enable = await httpJson('POST', '/v1/sys/mounts/secret', {
      type: 'kv',
      options: {version: '2'},
    });
    const mountOk = enable.ok || enable.status === 400 || enable.status === 204;
    push('OB03_KvV2Mount', mountOk, {status: enable.status});

    const secretA = 'lab-cred-A-not-for-production';
    const secretB = 'lab-cred-B-not-for-production';
    const pathA = '/v1/secret/data/accounts/AccountA/credential';
    const pathB = '/v1/secret/data/accounts/AccountB/credential';

    const writeA = await httpJson('POST', pathA, {data: {secret: secretA, status: 'BOUND'}});
    push('OB04_WriteAccountA', writeA.ok || writeA.status === 200 || writeA.status === 204, {
      status: writeA.status,
    });

    const writeB = await httpJson('POST', pathB, {data: {secret: secretB, status: 'BOUND'}});
    push('OB05_WriteAccountB', writeB.ok || writeB.status === 200 || writeB.status === 204, {
      status: writeB.status,
    });

    const readA = await httpJson('GET', pathA);
    const gotA = readA.json?.data?.data?.secret;
    push('OB06_ReadAccountA', readA.ok && gotA === secretA, {
      status: readA.status,
      secret: gotA,
    });

    // isolation: AccountB path must not return AccountA secret
    const readB = await httpJson('GET', pathB);
    const gotB = readB.json?.data?.data?.secret;
    push(
      'OB07_AccountIsolation',
      readB.ok && gotB === secretB && gotB !== secretA && gotA !== gotB,
      {status: readB.status, secret: gotB},
    );

    // revoke / delete AccountA
    const delA = await httpJson('DELETE', '/v1/secret/data/accounts/AccountA/credential');
    const readGone = await httpJson('GET', pathA);
    push(
      'OB08_RevokeAccountA',
      (delA.ok || delA.status === 204) && (readGone.status === 404 || !readGone.json?.data?.data?.secret),
      {delStatus: delA.status, readStatus: readGone.status},
    );

    // seal status (dev = unsealed)
    const seal = await httpJson('GET', '/v1/sys/seal-status');
    push('OB09_UnsealedDev', seal.ok && seal.json?.sealed === false, {
      sealed: seal.json?.sealed,
    });

    const formal = openbaoDoesNotFlipFormal({vaultOk: true});
    push('OB10_FormalFlagUnchanged', formal.DEVICE_TRUST_VERIFIED === false, formal);
  } catch (err) {
    push('OB_EXCEPTION', false, {error: String(err?.message || err)});
  } finally {
    await cleanup();
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    formalPassAdded: false,
    DEVICE_TRUST_VERIFIED: false,
  };
}
