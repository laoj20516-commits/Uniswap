/**
 * Deadline-based readiness helpers for the OpenBao non-dev lab (P5-STABILITY-02-LAB-AT09).
 * Pure + injectable clock/sleep so wait semantics are testable deterministically (no real bao process, no wall-clock).
 */
import fs from 'node:fs';
import path from 'node:path';

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Poll `probe` until it returns truthy or the deadline passes.
 * - A probe that throws counts as "not ready yet" (node still starting), never as ready.
 * - Returns exactly `true` / `false`; never throws for probe errors.
 * - Always probes at least once, even when timeoutMs is 0 or invalid.
 */
export async function waitUntilReady({
  probe,
  timeoutMs,
  intervalMs = 200,
  now = Date.now,
  sleep = realSleep,
}) {
  if (typeof probe !== 'function') return false;
  const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 0;
  const step = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 200;
  const deadline = now() + budget;
  for (;;) {
    let ready = false;
    try {
      ready = (await probe()) === true;
    } catch {
      ready = false;
    }
    if (ready) return true;
    if (now() >= deadline) return false;
    await sleep(step);
  }
}

/** KV v2 right after mount answers 400 "Upgrading from non-versioned to versioned data ..." until the upgrade finishes. */
export function isKvV2UpgradeComplete(probe) {
  if (!probe || typeof probe !== 'object') return false;
  if (probe.status === 0 || probe.status === undefined) return false;
  if (probe.status !== 400) return true;
  const first = probe.json?.errors?.[0];
  return !(typeof first === 'string' && first.startsWith('Upgrading from non-versioned'));
}

/** Raft: only the ACTIVE node answers /v1/sys/health with 200. */
export function isRaftActiveHealthStatus(status) {
  return status === 200;
}

/** Per-run private work directory so concurrent runs can never delete each other's raft storage. */
export function createRunWorkDir(workRoot) {
  fs.mkdirSync(workRoot, {recursive: true});
  return fs.mkdtempSync(path.join(workRoot, 'run-'));
}
