/**
 * Replace Windows directory junctions under upstream/trees with real portable copies.
 * Removes absolute sibling-Lab path dependency for IR03. Does not flip formal PASS.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');

function isReparse(p) {
  try {
    const st = fs.lstatSync(p);
    // Windows junction reports as directory + reparse; Node may expose isSymbolicLink
    if (st.isSymbolicLink()) return true;
  } catch {
    return false;
  }
  const q = spawnSync('cmd', ['/c', 'fsutil', 'reparsepoint', 'query', p], {encoding: 'utf8'});
  return q.status === 0;
}

function junctionTarget(p) {
  try {
    return fs.readlinkSync(p);
  } catch {
    /* fall through */
  }
  const ps = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `$t=(Get-Item -LiteralPath '${p.replace(/'/g, "''")}').Target; if ($t -is [array]) { $t[0] } else { $t }`,
    ],
    {encoding: 'utf8'},
  );
  return (ps.stdout || '').trim() || null;
}

function removeJunctionOnly(p) {
  // rmdir removes junction link without deleting target contents
  const r = spawnSync('cmd', ['/c', 'rmdir', p], {encoding: 'utf8'});
  if (r.status !== 0 && fs.existsSync(p)) {
    throw new Error(`rmdir junction failed: ${p}\n${r.stderr || r.stdout || ''}`);
  }
}

function robocopyTree(src, dest) {
  fs.mkdirSync(dest, {recursive: true});
  const r = spawnSync(
    'robocopy',
    [src, dest, '/E', '/COPY:DAT', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/nc', '/ns', '/np'],
    {encoding: 'utf8'},
  );
  // robocopy: 0–7 success-ish; >=8 failure
  const code = r.status ?? 16;
  if (code >= 8) {
    throw new Error(`robocopy failed ${src} -> ${dest} exit=${code}\n${r.stderr || r.stdout || ''}`);
  }
  return code;
}

if (!fs.existsSync(trees)) {
  console.log(JSON.stringify({ok: false, error: 'upstream/trees missing'}, null, 2));
  process.exitCode = 1;
  process.exit();
}

const names = fs.readdirSync(trees);
const results = [];

for (const name of names) {
  const p = path.join(trees, name);
  if (!isReparse(p)) {
    results.push({name, action: 'skip', reason: 'not-junction'});
    continue;
  }
  const target = junctionTarget(p);
  if (!target || !fs.existsSync(target)) {
    results.push({name, action: 'error', reason: 'missing-target', target});
    process.exitCode = 1;
    continue;
  }
  const tmp = path.join(trees, `._materialize_${name}_${Date.now()}`);
  console.error(`[materialize] ${name}: ${target} -> portable copy`);
  try {
    robocopyTree(target, tmp);
    removeJunctionOnly(p);
    fs.renameSync(tmp, p);
    if (isReparse(p)) {
      throw new Error('still a reparse after materialize');
    }
    results.push({name, action: 'materialized', from: target, path: `upstream/trees/${name}`});
  } catch (e) {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, {recursive: true, force: true});
    results.push({name, action: 'error', reason: String(e?.message || e), target});
    process.exitCode = 1;
  }
}

const out = {
  generatedAt: new Date().toISOString(),
  junctionMaterialized: results.filter((r) => r.action === 'materialized').length,
  stillJunction: results.filter((r) => r.action === 'error').length,
  results,
  SELF_CONTAINED_PACKAGE: false,
  note: 'Trees are local copies (no absolute junction). Review ZIP may still omit large trees; UPSTREAM_VERIFIED remains 0/14.',
  formalPass: false,
};

fs.mkdirSync(path.join(root, 'evidence', 'p0-remediation'), {recursive: true});
fs.writeFileSync(
  path.join(root, 'evidence', 'p0-remediation', 'JUNCTION-MATERIALIZE.json'),
  `${JSON.stringify(out, null, 2)}\n`,
);
console.log(JSON.stringify(out, null, 2));
