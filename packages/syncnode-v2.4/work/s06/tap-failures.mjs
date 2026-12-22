// Summarise `not ok` entries of a node --test TAP log: file, test name, first error line.
import fs from 'node:fs';
const lines = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
const out = [];
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^(\s*)not ok \d+ - (.*)$/);
  if (!m) continue;
  const indent = m[1].length;
  let location = '', error = '';
  for (let j = i + 1; j < lines.length && j < i + 80; j++) {
    if (new RegExp(`^\\s{0,${indent}}(not )?ok \\d+`).test(lines[j])) break;
    const loc = lines[j].match(/location: '(.*)'/);
    if (loc && !location) location = loc[1].replace(/\\\\/g, '\\').replace(/.*test-node\\/, '').replace(/:\d+:\d+$/, '');
    const err = lines[j].match(/^\s+error: (.*)$/);
    if (err && !error) {
      error = err[1];
      if (/^[|>]-?$/.test(error.trim())) error = (lines[j + 1] || '').trim() + ' ' + (lines[j + 2] || '').trim();
    }
  }
  if (/subtests? failed/.test(error)) continue;
  out.push({ file: location, name: m[2], error: error.replace(/^'|'$/g, '').slice(0, 160) });
}
const byFile = {};
for (const f of out) (byFile[f.file] ??= []).push(f);
for (const [file, list] of Object.entries(byFile)) {
  console.log(`\n## ${file} (${list.length})`);
  for (const f of list) console.log(`- ${f.name}\n    ${f.error}`);
}
console.log(`\nTOTAL ${out.length}`);
