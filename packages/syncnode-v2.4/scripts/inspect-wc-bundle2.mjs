import fs from 'node:fs';
const t = fs.readFileSync('web/v25/vendor/walletconnect-adapter.bundle.js', 'utf8');
const processHits = [...t.matchAll(/process\.[A-Za-z0-9_.]+/g)].map((m) => m[0]);
const counts = {};
for (const h of processHits) counts[h] = (counts[h] || 0) + 1;
console.log('process refs', counts);
const bufferHits = [...t.matchAll(/Buffer\.[A-Za-z0-9_]+|new Buffer\b|typeof Buffer/g)].map((m) => m[0]);
const bcounts = {};
for (const h of bufferHits) bcounts[h] = (bcounts[h] || 0) + 1;
console.log('buffer refs', bcounts);
// Find top-level free identifier usage that would throw on import
for (const name of ['process', 'Buffer', 'global', '__dirname', '__filename']) {
  const re = new RegExp(`\\b${name}\\b`, 'g');
  console.log(name, (t.match(re) || []).length);
}
