#!/usr/bin/env node
/**
 * P07-adjacent entry: delegates to syncnode-v2.4 R558 Playwright bind suite.
 * Keeps Bypass Lab web/ as the Playwright home (same as playwright-security.mjs).
 */
import {spawnSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const script = join(root, '..', '..', 'syncnode-v2.4', 'scripts', 'r558-playwright-bind.mjs');
const browsersPath =
  process.env.PLAYWRIGHT_BROWSERS_PATH ||
  join('C:\\SyncNode-Bypass-Lab-backup', 'pw-browsers');

const r = spawnSync(process.execPath, [script], {
  cwd: join(root, '..', '..', 'syncnode-v2.4'),
  encoding: 'utf8',
  env: {...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath},
  maxBuffer: 32 * 1024 * 1024,
});
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
process.exit(r.status === 0 ? 0 : 1);
