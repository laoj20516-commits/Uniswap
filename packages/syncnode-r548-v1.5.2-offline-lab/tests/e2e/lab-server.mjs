import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'server.mjs');

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

export function newStore() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synclab-e2e-')), 'state.json');
}

/** Starts a real lab server process and resolves once it reports LAB_READY. */
export function startLab({ port, store, env = {} }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER], {
      env: { ...process.env, LAB_PORT: String(port), LAB_STORE: store, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('LAB_START_TIMEOUT'));
    }, 15_000);
    child.stdout.on('data', (d) => {
      if (String(d).includes('LAB_READY')) {
        clearTimeout(timer);
        resolve({
          child,
          url: `http://127.0.0.1:${port}`,
          stop: () =>
            new Promise((done) => {
              if (child.exitCode !== null) return done();
              child.once('exit', () => done());
              child.kill();
            }),
        });
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (code !== null && code !== 0) reject(new Error(`LAB_EXITED_${code}`));
    });
  });
}
