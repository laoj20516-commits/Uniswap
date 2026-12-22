import fs from 'node:fs';
const p = 'web/v25/vendor/walletconnect-adapter.bundle.js';
const t = fs.readFileSync(p, 'utf8');
console.log(JSON.stringify({
  len: t.length,
  hasExport: /\bexport\b/.test(t),
  exportSamples: [...t.matchAll(/\bexport\s+\{[^}]+\}/g)].slice(0, 5).map((m) => m[0]),
  requireCount: (t.match(/\brequire\(/g) || []).length,
  processCount: (t.match(/\bprocess\./g) || []).length,
  nodeImportCount: (t.match(/from\s+["']node:/g) || []).length,
  bufferCount: (t.match(/\bBuffer\./g) || []).length,
  tail: t.slice(-400),
  head: t.slice(0, 200),
}, null, 2));
