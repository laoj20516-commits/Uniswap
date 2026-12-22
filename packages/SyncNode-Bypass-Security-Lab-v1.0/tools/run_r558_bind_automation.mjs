#!/usr/bin/env node
/**
 * Bridge → SyncNode unified R558 runner (single session; no duplicate unlock/watch/labs).
 *
 *   node tools/run_r558_bind_automation.mjs
 *   node tools/run_r558_bind_automation.mjs --ui
 *   node tools/run_r558_bind_automation.mjs --with-p07 --ui
 *   node tools/run_r558_bind_automation.mjs --labs
 */
import {spawnSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const syncnode = join(root, '..', 'syncnode-v2.4');
const browsersPath =
  process.env.PLAYWRIGHT_BROWSERS_PATH ||
  join('C:\\SyncNode-Bypass-Lab-backup', 'pw-browsers');

const passthrough = process.argv.slice(2);
// Default: include labs once inside unified run (avoid separate preflight here).
if (!passthrough.includes('--labs') && !passthrough.includes('--ui') && !passthrough.includes('--no-labs')) {
  passthrough.push('--labs');
}
const filtered = passthrough.filter((a) => a !== '--no-labs');

const r = spawnSync(
  process.execPath,
  [join(syncnode, 'scripts', 'r558-run.mjs'), ...filtered],
  {
    cwd: syncnode,
    encoding: 'utf8',
    env: {...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath},
    maxBuffer: 32 * 1024 * 1024,
  },
);
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
process.exit(r.status === 0 ? 0 : 1);
