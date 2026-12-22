import fs from 'node:fs';

// Windows refuses to replace a file another process holds open without share-delete
// (Defender / Search Indexer scanning a just-written ledger). Those locks clear within
// milliseconds, so a short bounded retry avoids failing the relay closed on a transient scan.
const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES']);
const DELAYS_MS = [15, 30, 60, 120, 240, 480];
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function renameWithRetry(from, to, { rename = fs.renameSync, sleep = sleepSync, delays = DELAYS_MS } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return rename(from, to);
    } catch (e) {
      if (!TRANSIENT.has(e?.code) || attempt >= delays.length) throw e;
      sleep(delays[attempt]);
    }
  }
}
