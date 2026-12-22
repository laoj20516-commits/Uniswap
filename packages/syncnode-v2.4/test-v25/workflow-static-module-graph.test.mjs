import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createV25App } from '../server/v25-workflow.mjs';
import { isolateWorkflowArtifacts } from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

// P5 family D — static module-graph integrity for /workflow pages.
// Only GETs static assets from a bare app: no wallet, no credential upload, no vault, no relay.
const WEB_V25 = fileURLToPath(new URL('../web/v25/', import.meta.url));

const STATIC_IMPORT = /(?:^|[\s;}])(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g;
const DYNAMIC_IMPORT = /import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
const SCRIPT_SRC = /<script[^>]*\ssrc=["']([^"']+)["']/g;

function relativeSpecifiers(source) {
  const found = new Set();
  for (const re of [STATIC_IMPORT, DYNAMIC_IMPORT]) {
    re.lastIndex = 0;
    for (const m of source.matchAll(re)) found.add(m[1]);
  }
  return [...found];
}

async function startApp(t) {
  const app = createV25App({ engine: {}, services: {} });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }));
  return 'http://127.0.0.1:' + server.address().port;
}

test('should serve every module reachable from account-vault.html when the page is opened', async (t) => {
  // Arrange
  const origin = await startApp(t);
  const entry = new URL('/workflow/account-vault.html', origin);
  const html = await (await fetch(entry)).text();
  const queue = [...html.matchAll(SCRIPT_SRC)].map((m) => new URL(m[1], entry).href);
  const seen = new Set();
  const failures = [];

  // Act
  while (queue.length) {
    const href = queue.shift();
    if (seen.has(href)) continue;
    seen.add(href);
    const res = await fetch(href);
    if (res.status !== 200) { failures.push(`${res.status} ${new URL(href).pathname}`); continue; }
    if (!/\.(m?js)$/.test(new URL(href).pathname)) continue;
    for (const spec of relativeSpecifiers(await res.text())) queue.push(new URL(spec, href).href);
  }

  // Assert
  assert.ok(seen.size >= 7, `module graph unexpectedly small: ${[...seen].join(', ')}`);
  assert.deepEqual(failures, [], 'account-vault.html module graph must load without 404');
  assert.ok([...seen].some((href) => href.endsWith('/workflow/shared/relay-clock.js')), 'relay-clock.js is part of the graph');
});

test('should serve every local module imported by any web/v25 page entry', async (t) => {
  // Arrange
  const origin = await startApp(t);
  const pages = fs.readdirSync(WEB_V25).filter((name) => name.endsWith('.html'));
  const failures = [];

  // Act
  for (const page of pages) {
    const entry = new URL('/workflow/' + page, origin);
    const res = await fetch(entry);
    if (res.status !== 200) continue; // pages not served by the app are outside this check
    const queue = [...(await res.text()).matchAll(SCRIPT_SRC)]
      .map((m) => new URL(m[1], entry))
      .filter((url) => url.origin === origin)
      .map((url) => url.href);
    const seen = new Set();
    while (queue.length) {
      const href = queue.shift();
      if (seen.has(href)) continue;
      seen.add(href);
      const asset = await fetch(href);
      if (asset.status !== 200) { failures.push(`${page}: ${asset.status} ${new URL(href).pathname}`); continue; }
      if (!/\.(m?js)$/.test(new URL(href).pathname)) continue;
      for (const spec of relativeSpecifiers(await asset.text())) queue.push(new URL(spec, href).href);
    }
  }

  // Assert
  assert.deepEqual(failures, []);
});

test('should keep rejecting shared modules outside the allowlist when requested by name', async (t) => {
  // Arrange
  const origin = await startApp(t);

  // Act + Assert: unknown names, traversal and server-side files are never served from /workflow/shared
  for (const name of ['not-listed.js', 'package.json', '..%2Fv25-workflow.mjs', '%2e%2e%2f%2e%2e%2fserver%2Fv25-workflow.mjs']) {
    const res = await fetch(`${origin}/workflow/shared/${name}`);
    assert.notEqual(res.status, 200, `/workflow/shared/${name} must not be served`);
  }
  assert.equal((await fetch(`${origin}/workflow/shared/relay-clock.js`)).status, 200);
});
