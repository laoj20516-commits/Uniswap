/**
 * U07 P0 — OpenBao non-dev (raft storage) experimental acceptance.
 * Separate from `bao server -dev`. Does not flip DEVICE_TRUST_VERIFIED / formal PASS.
 */
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {runCliAsync} from './async-cli.mjs';
import {openbaoDoesNotFlipFormal} from './openbao-lab.mjs';
import {createRunWorkDir, isKvV2UpgradeComplete, isRaftActiveHealthStatus, waitUntilReady} from './readiness-wait.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_EXE = path.join(root, 'upstream', 'openbao-bin', 'bao.exe');
// Each invocation gets its OWN run directory under this root. One shared directory let concurrent callers
// (p09 test, AT09, tools/u07-openbao-nondev-check) delete each other's raft storage through the initial rmSync
// (P5-STABILITY-02-LAB-AT09).
const WORK_ROOT = path.join(root, 'evidence', 'u07-openbao', 'nondev-work');

function reserveLocalPort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close((err) => (err ? reject(err) : resolve(port)));
    });
    s.on('error', reject);
  });
}

async function httpJson(baseAddr, method, urlPath, body, token) {
  const headers = {'Content-Type': 'application/json'};
  if (token) headers['X-Vault-Token'] = token;
  const res = await fetch(`${baseAddr}${urlPath}`, {
    method,
    headers,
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

function writeHcl(storagePath, hclPath, apiPort, clusterPort) {
  // OpenBao 2.7.x Windows binary: `file` storage is unavailable; use integrated raft.
  const raftPath = storagePath.replace(/\\/g, '/');
  const hcl = `
storage "raft" {
  path    = "${raftPath}"
  node_id = "dt-lab-nondev-1"
}

listener "tcp" {
  address     = "127.0.0.1:${apiPort}"
  tls_disable = true
}

api_addr     = "http://127.0.0.1:${apiPort}"
cluster_addr = "https://127.0.0.1:${clusterPort}"
ui           = false
`;
  fs.writeFileSync(hclPath, hcl);
}

function killBaoTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    return;
  }
  try {
    child.kill('SIGKILL');
  } catch {
    /* ignore */
  }
}

// readyTimeoutMs / workRoot default to the production-lab values; they exist so exception semantics can be tested without a 60 s wait
// and without touching the shared evidence directory.
// observer (optional, read-only, default off): observer({ev, ms, ...}) receives lifecycle events for causal experiments
// (P5-REMEDIATION-BATCH05 AT09-R04/R05). Observer errors are swallowed and can never affect a run.
export async function runOpenBaoNonDevLabCases({exe = DEFAULT_EXE, readyTimeoutMs = 60_000, workRoot = WORK_ROOT, observer = null} = {}) {
  const cases = [];
  const t0 = Date.now();
  const emit = (ev, data = {}) => {
    if (typeof observer !== 'function') return;
    try {
      observer({ev, ms: Date.now() - t0, ...data});
    } catch {
      /* observation must never change behaviour */
    }
  };
  const push = (name, pass, detail = {}) => {
    cases.push({name, pass, ...detail});
    emit('case', {name, pass});
  };

  if (!fs.existsSync(exe)) {
    return {
      ok: false,
      mode: 'non-dev-raft',
      passed: 0,
      total: 1,
      failed: ['ND00_MissingBinary'],
      cases: [{name: 'ND00_MissingBinary', pass: false}],
      productionAcceptance: false,
      formalPassAdded: false,
      DEVICE_TRUST_VERIFIED: false,
    };
  }

  const WORK = createRunWorkDir(workRoot);
  const storagePath = path.join(WORK, 'raft-storage');
  const hclPath = path.join(WORK, 'openbao-raft.hcl');
  fs.mkdirSync(storagePath, {recursive: true});
  const apiPort = await reserveLocalPort();
  const clusterPort = await reserveLocalPort();
  const ADDR = `http://127.0.0.1:${apiPort}`;
  writeHcl(storagePath, hclPath, apiPort, clusterPort);

  const child = spawn(exe, ['server', `-config=${hclPath}`], {
    cwd: root,
    env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR},
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  emit('child-spawned', {pid: child.pid, apiPort});
  child.on('exit', (code, signal) => emit('child-exit', {code, signal}));
  child.on('error', (err) => emit('child-error', {message: String(err?.message || err)}));

  let bootLog = '';
  // Observer-only: server log lines (redacted) with the time they reached us, to line server state up with client errors.
  const emitLogLines = (chunk) => {
    if (typeof observer !== 'function') return;
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.trim()) continue;
      emit('boot-log', {line: line.replace(/Unseal Key:\s*\S+/gi, '[REDACTED]').replace(/hvs\.\S+|s\.[A-Za-z0-9]{24,}/g, '[REDACTED]').slice(0, 200)});
    }
  };
  child.stdout?.on('data', (d) => {
    bootLog += d.toString();
    emitLogLines(d.toString());
  });
  child.stderr?.on('data', (d) => {
    bootLog += d.toString();
    emitLogLines(d.toString());
  });

  // Async bao CLI calls (operator init / unseal). Never use spawnSync for them: a synchronous child freezes the event loop that the
  // OTHER concurrently running lab execution shares, and OpenBao closes its already-accepted, request-less connection after ~10 s
  // (P5 Batch05 mechanism H07 -> ECONNRESET). Tracked so cleanup can kill a CLI child that is still running.
  const activeCli = new Set();
  const runCli = async (name, args) => {
    const startedAt = Date.now();
    emit('cli-start', {name});
    const result = await runCliAsync(exe, args, {env: {...process.env, BAO_ADDR: ADDR, VAULT_ADDR: ADDR}, active: activeCli});
    // observer data never includes args (the unseal key is an argument) nor stdout/stderr
    emit('cli-end', {
      name,
      durMs: Date.now() - startedAt,
      status: result.status,
      signal: result.signal,
      spawnError: result.error ? String(result.error.code || result.error.message || result.error).slice(0, 80) : undefined,
    });
    return result;
  };

  const cleanup = async () => {
    for (const cliChild of activeCli) killBaoTree(cliChild);
    killBaoTree(child);
    await delay(500);
    // Synthetic lab data only; remove this run's private directory (retry: Windows may still hold raft files briefly).
    try {
      fs.rmSync(WORK, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
    } catch (error) {
      console.warn(`[openbao-nondev-lab] could not remove ${WORK}: ${error?.message || error}`);
    }
  };

  try {
    // Readiness wait (deadline based): a cold start of the bao process takes well beyond 12 s on a loaded host.
    // uninitialized/sealed answers 501/503/472 etc — any HTTP response means the listener is up.
    const up = await waitUntilReady({
      timeoutMs: readyTimeoutMs,
      probe: async () => (await fetch(`${ADDR}/v1/sys/health`)).status > 0,
    });
    push('ND01_FileServerListening', up, {
      apiPort,
      bootTail: bootLog.slice(-300).replace(/Unseal Key:\s*\S+/gi, '[REDACTED]'),
    });
    if (!up) {
      await cleanup();
      return summarize(cases, false);
    }

    const init = await runCli('operator-init', ['operator', 'init', '-key-shares=1', '-key-threshold=1', '-format=json']);
    let initJson = null;
    try {
      initJson = JSON.parse(init.stdout || '{}');
    } catch {
      initJson = null;
    }
    const unsealKey = initJson?.unseal_keys_b64?.[0] || initJson?.unseal_keys_hex?.[0];
    const rootToken = initJson?.root_token;
    push('ND02_OperatorInit', Boolean(unsealKey && rootToken), {
      exit: init.status,
      stderrTail: (init.stderr || '').slice(-200),
    });
    if (!unsealKey || !rootToken) {
      await cleanup();
      return summarize(cases, false);
    }

    // do not persist raw keys to disk evidence — keep in memory only for this run
    const unseal = await runCli('operator-unseal', ['operator', 'unseal', unsealKey]);
    push('ND03_Unseal', unseal.status === 0, {exit: unseal.status});

    const seal = await httpJson(ADDR, 'GET', '/v1/sys/seal-status');
    // Raft elects its leader asynchronously after unseal; /v1/sys/health is 200 only on the ACTIVE node. Writing before
    // that returns 5xx (observed as ND05-ND08 failures under host load), so wait for readiness instead of racing it.
    const active = await waitUntilReady({
      timeoutMs: readyTimeoutMs,
      probe: async () => isRaftActiveHealthStatus((await fetch(`${ADDR}/v1/sys/health`)).status),
    });
    push('ND04_SealStatusUnsealed', seal.ok && seal.json?.sealed === false && active, {
      sealed: seal.json?.sealed,
      initialized: seal.json?.initialized,
      active,
    });

    const enable = await httpJson(
      ADDR,
      'POST',
      '/v1/sys/mounts/secret',
      {type: 'kv', options: {version: '2'}},
      rootToken,
    );
    // A freshly mounted KV v2 backend answers 400 "Upgrading from non-versioned to versioned data ... unavailable for a
    // brief period" until its background upgrade finishes (seconds on a loaded host). Wait for that signal to clear
    // instead of writing into it.
    const kvReady = await waitUntilReady({
      timeoutMs: readyTimeoutMs,
      probe: async () => isKvV2UpgradeComplete(await httpJson(ADDR, 'GET', '/v1/secret/config', undefined, rootToken)),
    });
    push('ND05_KvV2Mount', (enable.ok || enable.status === 204 || enable.status === 400) && kvReady, {
      status: enable.status,
      kvReady,
    });

    const pathA = '/v1/secret/data/accounts/AccountA/credential';
    const pathB = '/v1/secret/data/accounts/AccountB/credential';
    const secretA = 'nondev-cred-A';
    const secretB = 'nondev-cred-B';

    const writeA = await httpJson(ADDR, 'POST', pathA, {data: {secret: secretA}}, rootToken);
    const writeB = await httpJson(ADDR, 'POST', pathB, {data: {secret: secretB}}, rootToken);
    push('ND06_WriteIsolationPaths', (writeA.ok || writeA.status === 200) && (writeB.ok || writeB.status === 200), {
      a: writeA.status,
      b: writeB.status,
      aErrors: writeA.json?.errors,
      bErrors: writeB.json?.errors,
    });

    const readA = await httpJson(ADDR, 'GET', pathA, undefined, rootToken);
    const readB = await httpJson(ADDR, 'GET', pathB, undefined, rootToken);
    const gotA = readA.json?.data?.data?.secret;
    const gotB = readB.json?.data?.data?.secret;
    push(
      'ND07_AccountIsolation',
      gotA === secretA && gotB === secretB && gotA !== gotB,
      {aOk: gotA === secretA, bOk: gotB === secretB},
    );

    const delA = await httpJson(ADDR, 'DELETE', pathA, undefined, rootToken);
    const gone = await httpJson(ADDR, 'GET', pathA, undefined, rootToken);
    push(
      'ND08_Revoke',
      (delA.ok || delA.status === 204) && (gone.status === 404 || !gone.json?.data?.data?.secret),
      {del: delA.status, read: gone.status},
    );

    const formal = openbaoDoesNotFlipFormal({vaultOk: true});
    push('ND09_FormalFlagUnchanged', formal.DEVICE_TRUST_VERIFIED === false, formal);
    push('ND10_NotProductionClaim', true, {
      note: 'Non-dev raft backend lab experiment ≠ production HA / auto-unseal / TLS acceptance',
      productionAcceptance: false,
    });
  } catch (err) {
    emit('exception', {
      message: String(err?.message || err),
      cause: err?.cause ? String(err.cause.code || err.cause.message || err.cause).slice(0, 120) : undefined,
      afterCase: cases.at(-1)?.name,
      childAlive: child.exitCode === null && child.signalCode === null,
      bootTail: bootLog.slice(-600).replace(/Unseal Key:\s*\S+/gi, '[REDACTED]').replace(/hvs\.\S+|s\.[A-Za-z0-9]{24,}/g, '[REDACTED]'),
    });
    // afterCase = the last case that completed, i.e. the exception happened in the step that follows it (observation only).
    push('ND_EXCEPTION', false, {
      error: String(err?.message || err),
      cause: err?.cause ? String(err.cause.code || err.cause.message || err.cause).slice(0, 120) : undefined,
      afterCase: cases.at(-1)?.name,
    });
  } finally {
    await cleanup();
  }

  return summarize(cases, true);
}

function summarize(cases, attempted) {
  const failed = cases.filter((c) => !c.pass);
  return {
    ok: attempted && failed.length === 0,
    mode: 'non-dev-raft',
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    productionAcceptance: false,
    formalPassAdded: false,
    DEVICE_TRUST_VERIFIED: false,
    UPSTREAM_VERIFIED: false,
    note: 'Lab non-dev raft experiment (tls_disable lab-only) — independent production vault acceptance still required',
  };
}
