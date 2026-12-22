/**
 * P5-REMEDIATION-BATCH05 AT09-R04/R05 — deterministic mechanism check (no statistics).
 *
 * Candidate mechanism (H07, derived from the unseal-window data): the lab's two concurrent executions share ONE Node event loop and
 * both call spawnSync (bao CLI). A spawnSync in lab B freezes lab A's loop. If that freeze happens after lab A's TCP connection was
 * accepted by OpenBao but before lab A wrote the request, OpenBao's HTTP server (Go net/http ReadHeaderTimeout, ~10 s) closes the idle
 * connection and lab A then sees ECONNRESET on a "fresh" socket.
 *
 * Checks (single bao server, sandbox lab binary, synthetic data only, loopback):
 *  E1  raw TCP connection that never sends a request: when does the SERVER close it?          (expect ~10 s)
 *  E2  raw TCP connection that sends only part of the header: when does the SERVER close it?   (expect ~10 s)
 *  E3  control: connect and send a full request immediately                                    (expect 200)
 *  E4  connect, freeze THIS process' event loop for 5 s (Atomics.wait), then write the request (expect 200, below the timeout)
 *  E5  same with an 11 s freeze                                                                (expect reset/closed: no response)
 * Observation only. Nothing here changes the lab or its security expectations.
 * Usage: node tools/p5-b05-readheader-timeout.mjs <outJson>
 */
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(labRoot, 'upstream', 'openbao-bin', 'bao.exe');
const outFile = process.argv[2];

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'b05-rht-'));
fs.mkdirSync(path.join(work, 'raft'));
const free = () =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
const apiPort = await free();
const clusterPort = await free();
const hcl = path.join(work, 'c.hcl');
// Same listener settings as the lab (no http_read_header_timeout override => server default).
fs.writeFileSync(
  hcl,
  `storage "raft" {\n path = "${path.join(work, 'raft').replace(/\\/g, '/')}"\n node_id = "rht-1"\n}\nlistener "tcp" {\n address = "127.0.0.1:${apiPort}"\n tls_disable = true\n}\napi_addr = "http://127.0.0.1:${apiPort}"\ncluster_addr = "https://127.0.0.1:${clusterPort}"\nui = false\n`,
);
const child = spawn(exe, ['server', `-config=${hcl}`], {stdio: 'ignore', windowsHide: true});
const stop = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {stdio: 'ignore', windowsHide: true});
  else child.kill('SIGKILL');
};
process.on('exit', stop);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 300; i++) {
  const ok = await new Promise((resolve) => {
    const s = net.connect(apiPort, '127.0.0.1', () => {
      s.destroy();
      resolve(true);
    });
    s.on('error', () => resolve(false));
  });
  if (ok) break;
  await sleep(100);
}

const REQUEST = 'GET /v1/sys/health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n';
const results = {};

/** Open a connection; optionally write `first` immediately; report how the SERVER ended it and when (client-side observation). */
function observeServerClose({first = null, maxMs = 16_000}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let bytes = 0;
    let firstLine = null;
    const s = net.connect(apiPort, '127.0.0.1', () => {
      if (first) s.write(first);
    });
    const done = (how, extra = {}) => {
      clearTimeout(guard);
      s.destroy();
      resolve({how, afterMs: Date.now() - t0, bytesReceived: bytes, statusLine: firstLine, ...extra});
    };
    const guard = setTimeout(() => done('still-open-at-limit'), maxMs);
    s.on('data', (d) => {
      bytes += d.length;
      firstLine ??= d.toString('latin1').split('\r\n')[0].slice(0, 40);
    });
    s.on('end', () => done('server-fin'));
    s.on('close', () => done('closed'));
    s.on('error', (e) => done('error', {code: e.code}));
  });
}

results.E1_connect_no_bytes = await observeServerClose({});
results.E2_partial_header = await observeServerClose({first: 'GET /v1/sys/health HTTP/1.1\r\nHost: 127.0.0.1\r\n'});
results.E3_control_immediate_full_request = await observeServerClose({first: REQUEST, maxMs: 5000});

/**
 * Establish the connection (wait for 'connect': net.connect() defers the real connect() to nextTick, so freezing right after it would
 * freeze BEFORE the connection exists), then freeze THIS event loop for `freezeMs` (a sibling lab's spawnSync), then write the request.
 * This is the AT09 state: connection accepted by the server, request not yet written by the client.
 */
function freezeThenWrite(freezeMs) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let bytes = 0;
    let line = null;
    let closedByServerDuringFreeze = false;
    const s = net.connect(apiPort, '127.0.0.1');
    const finish = (how, extra = {}) => {
      clearTimeout(guard);
      s.destroy();
      resolve({freezeMs, how, totalMs: Date.now() - t0, bytesReceived: bytes, statusLine: line, ...extra});
    };
    const guard = setTimeout(() => finish('no-response-within-limit'), freezeMs + 8000);
    s.on('data', (d) => {
      bytes += d.length;
      line ??= d.toString('latin1').split('\r\n')[0].slice(0, 40);
    });
    s.on('end', () => finish(bytes > 0 ? 'got-response' : 'server-fin-without-response'));
    s.on('error', (e) => finish('error', {code: e.code}));
    s.on('connect', () => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, freezeMs); // synchronous freeze, as spawnSync does
      closedByServerDuringFreeze = s.destroyed;
      s.write(REQUEST, (err) => {
        if (err) finish('write-error', {code: err.code, closedByServerDuringFreeze});
      });
    });
  });
}
results.E4_freeze_5s = await freezeThenWrite(5000);
results.E5_freeze_11s = await freezeThenWrite(11_000);

stop();
fs.rmSync(work, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
const out = {
  tool: 'p5-b05-readheader-timeout',
  note: 'REPORTED. Synthetic sandbox bao, loopback, one host/one binary. Establishes whether the server closes a request-less connection at ~10 s and whether a >10 s client event-loop freeze reproduces the AT09 symptom; it does not by itself prove this is what happened in every historical AT09 failure.',
  results,
};
console.log(JSON.stringify(out, null, 2));
if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
