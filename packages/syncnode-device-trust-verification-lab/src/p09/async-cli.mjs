/**
 * P5 Batch06 (B06-R01) — non-blocking replacement for `spawnSync` when the OpenBao lab runs `bao operator init|unseal`.
 *
 * Why: two lab executions run concurrently in ONE Node process (p17). A `spawnSync` in one execution freezes the shared event loop,
 * so the other execution's already-accepted HTTP connection cannot write its request; OpenBao closes request-less connections after
 * ~10 s and the client then sees ECONNRESET (Batch05 mechanism H07). Awaiting an async child keeps the loop running.
 *
 * Contract (kept identical to what the lab read from spawnSync, so callers' fail-closed handling does not change):
 *  - always RESOLVES, never throws and never hangs on a spawn failure;
 *  - `status` is the exit code, or `null` when the process could not be started or was killed by a signal;
 *  - `error` is set when the process could not be started;
 *  - `stdout` / `stderr` are the full utf8 output;
 *  - a tracked child (`active` set) is removed when it ends, so a cleanup path can kill whatever is still running.
 * No retries, no timeout of its own (the original spawnSync had none; the surrounding test timeout still applies), and nothing is
 * logged here: stdout may contain unseal material and is returned to the caller only.
 */
import {spawn} from 'node:child_process';

export function runCliAsync(file, args, {env, active = null, spawnImpl = spawn} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let child = null;
    let stdout = '';
    let stderr = '';
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (child) active?.delete(child);
      resolve({stdout, stderr, status: null, signal: null, ...result});
    };
    try {
      child = spawnImpl(file, args, {env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    } catch (error) {
      finish({error});
      return;
    }
    active?.add(child);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d) => {
      stdout += d;
    });
    child.stderr?.on('data', (d) => {
      stderr += d;
    });
    // 'error' = could not start (ENOENT, EACCES...); 'close' = ended and stdio flushed.
    child.on('error', (error) => finish({error}));
    child.on('close', (code, signal) => finish({status: code, signal}));
  });
}
