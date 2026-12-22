import {performance} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';

const seconds = Number(process.argv[2] ?? 3600);
if (!Number.isInteger(seconds) || seconds <= 0 || seconds > 259200) {
  throw Error('Duration must be an integer between 1 and 259200 seconds');
}
const port = Number(process.argv[3] ?? 8809);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid loopback port');
const deadline = performance.now() + seconds * 1000;
const paths = ['/health', '/api/v1/integration/session'];
let cycles = 0;
let failures = 0;
let failedCycles = 0;

while (performance.now() < deadline) {
  const probes = await Promise.all(paths.map(async path => {
    try {
      const response = await fetch('http://127.0.0.1:' + port + path, {signal: AbortSignal.timeout(12000)});
      const data = await response.json().catch(() => null);
      const state = ['ok', 'live', 'stale', 'expired', 'unavailable'].includes(data?.status) ? data.status : 'invalid';
      const failure = /^[A-Z0-9_]{1,40}$/.test(data?.failure) || data?.failure === 'TimeoutError' ? data.failure : undefined;
      return {path, http: response.status, state, failure, ok: response.ok && ['ok','live'].includes(state)};
    } catch (error) {
      const code = error.cause?.code || error.name;
      return {path, error: /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : 'UNKNOWN', ok: false};
    }
  }));
  const failed = probes.filter(probe => !probe.ok).length;
  failures += failed;
  failedCycles += Number(failed > 0);
  cycles++;
  console.log(JSON.stringify({time: new Date().toISOString(), cycles, failures, failedCycles, probes}));
  const remaining = deadline - performance.now();
  if (remaining > 0) await sleep(Math.min(10_000, remaining));
}
process.exitCode = failures ? 1 : 0;
