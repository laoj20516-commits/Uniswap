import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { acquireRunLock, writeJsonExclusive } from '../scripts/v33-run-lock.mjs';

const LOCK_MODULE = pathToFileURL(path.resolve(import.meta.dirname, '../scripts/v33-run-lock.mjs')).href;

function tryLockInChild(lockFile, holdMs) {
  const code = `
    const { acquireRunLock } = await import(${JSON.stringify(LOCK_MODULE)});
    try { acquireRunLock(${JSON.stringify(lockFile)}); console.log('ACQUIRED'); }
    catch { console.log('REFUSED'); process.exit(0); }
    await new Promise((r) => setTimeout(r, ${holdMs}));
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', () => resolve(out.trim()));
  });
}

describe('v33-run-lock', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v33-lock-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('should refuse a second holder while the lock is held and allow it after release', () => {
    const lock = path.join(dir, 'cache', 'deploy.lock');
    const release = acquireRunLock(lock, { pid: 42, now: () => 'T0' });
    assert.deepEqual(JSON.parse(fs.readFileSync(lock, 'utf8')), { pid: 42, acquiredAt: 'T0' });
    assert.throws(() => acquireRunLock(lock), /deploy\.lock exists.*do not resend/);
    release();
    release();
    assert.equal(fs.existsSync(lock), false);
    acquireRunLock(lock)();
  });

  it('should grant the lock to exactly one of several concurrent processes', async () => {
    const lock = path.join(dir, 'deploy.lock');
    const results = await Promise.all(Array.from({ length: 6 }, () => tryLockInChild(lock, 1500)));
    assert.equal(results.filter((r) => r === 'ACQUIRED').length, 1, results.join(','));
    assert.equal(results.filter((r) => r === 'REFUSED').length, 5, results.join(','));
  });

  it('should never overwrite an existing deployment record', () => {
    const file = path.join(dir, 'manifest.local.json');
    writeJsonExclusive(file, { txID: 'first' });
    assert.throws(() => writeJsonExclusive(file, { txID: 'second' }), /already exists; refusing to overwrite/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { txID: 'first' });
  });
});
