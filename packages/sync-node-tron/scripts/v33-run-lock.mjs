// Single-run guards for the V3.3 Nile deployers. The state file alone is check-then-write, so two concurrent
// --execute runs can both see "no state" and both broadcast. The lock is created with O_EXCL ('wx'), which the
// filesystem grants to exactly one process; manifests are written the same way so a record is never overwritten.
import fs from 'node:fs';
import path from 'node:path';

export function acquireRunLock(file, { pid = process.pid, now = () => new Date().toISOString() } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let fd;
  try {
    fd = fs.openSync(file, 'wx');
  } catch (e) {
    if (e?.code === 'EEXIST') {
      throw Error(
        `${path.basename(file)} exists: another --execute run holds it, or a previous run was killed. ` +
          'Check the chain and the deploy state file before removing it by hand; do not resend',
      );
    }
    throw e;
  }
  try {
    fs.writeSync(fd, JSON.stringify({ pid, acquiredAt: now() }) + '\n');
  } finally {
    fs.closeSync(fd);
  }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    fs.rmSync(file, { force: true });
  };
}

export function writeJsonExclusive(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  } catch (e) {
    if (e?.code === 'EEXIST') throw Error(`${path.basename(file)} already exists; refusing to overwrite a deployment record`);
    throw e;
  }
}
