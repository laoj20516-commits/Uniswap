#!/usr/bin/env node
/**
 * Independent hash verifier for P5 evidence packages (reviewer-side; uses only node:crypto / node:fs, no author tooling).
 * Usage: node verify-sha256.mjs <sums-file> <base-dir>
 *   sums-file lines: "<64-hex>  <relative/path>" (sha256sum style, two spaces) or "<64-hex> *<path>".
 * Exit 0 only when every listed file exists and matches. Prints each mismatch / missing file and a final count line.
 * The reviewer should ALSO list the base dir and compare against the sums file for files that are present but NOT listed (extra files).
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [sums, base] = process.argv.slice(2);
if (!sums || !base) {
  console.error('usage: node verify-sha256.mjs <sums-file> <base-dir>');
  process.exit(64);
}
let ok = 0;
let bad = 0;
let missing = 0;
const listed = new Set();
for (const line of fs.readFileSync(sums, 'utf8').split(/\r?\n/)) {
  const m = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line.trim());
  if (!m) continue;
  const rel = m[2].trim();
  listed.add(path.normalize(rel).toLowerCase());
  const file = path.join(base, rel);
  if (!fs.existsSync(file)) {
    missing++;
    console.log(`MISSING  ${rel}`);
    continue;
  }
  const actual = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (actual.toLowerCase() === m[1].toLowerCase()) ok++;
  else {
    bad++;
    console.log(`MISMATCH ${rel}\n  expected ${m[1]}\n  actual   ${actual}`);
  }
}
// files under base that the sums file does not list (informational; not an error by itself)
const unlisted = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (!listed.has(path.normalize(path.relative(base, p)).toLowerCase())) unlisted.push(path.relative(base, p));
  }
})(base);
console.log(JSON.stringify({sums: path.basename(sums), verified: ok, mismatched: bad, missing, unlistedFilesUnderBase: unlisted.length}));
if (unlisted.length && unlisted.length <= 40) console.log(`UNLISTED (informational):\n  ${unlisted.join('\n  ')}`);
process.exit(bad === 0 && missing === 0 ? 0 : 1);
