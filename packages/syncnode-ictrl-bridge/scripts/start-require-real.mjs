#!/usr/bin/env node
process.env.SYNCNODE_ICTRL_REQUIRE_REAL = '1';
if (!process.env.SYNCNODE_ICTRL_VERIFIED_MANIFEST) {
  console.error(JSON.stringify({
    ok: false,
    code: 'ICTRL_MANIFEST_PATH',
    hint: 'Set SYNCNODE_ICTRL_VERIFIED_MANIFEST before start:require-real',
  }, null, 2));
  process.exit(2);
}
await import('../src/server.mjs');
