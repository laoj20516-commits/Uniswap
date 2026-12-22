#!/usr/bin/env node
/** Run static + Playwright Vue Shell A regression. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const node = process.execPath;

function run(script) {
  const r = spawnSync(node, [path.join(dir, script)], {
    stdio: 'inherit',
    env: process.env,
  });
  if (r.status !== 0) process.exit(r.status || 1);
}

run('r547-vue-shell-a-check.mjs');
run('r547-vue-shell-a-browser.mjs');
console.log('\nVue Shell A regression: static + browser OK (FIELD items remain for iOS/TronLink)');
