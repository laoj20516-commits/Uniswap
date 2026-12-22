/**
 * Portable tree acquire helpers — prefer real copy over Windows junction.
 * Keeps IR03 free of absolute sibling-Lab path dependencies.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function isReparse(p) {
  try {
    if (fs.lstatSync(p).isSymbolicLink()) return true;
  } catch {
    return false;
  }
  const q = spawnSync('cmd', ['/c', 'fsutil', 'reparsepoint', 'query', p], {encoding: 'utf8'});
  return q.status === 0;
}

export function removeJunctionOnly(p) {
  const r = spawnSync('cmd', ['/c', 'rmdir', p], {encoding: 'utf8'});
  if (r.status !== 0 && fs.existsSync(p)) {
    throw new Error(`rmdir junction failed: ${p}\n${r.stderr || r.stdout || ''}`);
  }
}

export function robocopyTree(src, dest) {
  fs.mkdirSync(dest, {recursive: true});
  const r = spawnSync(
    'robocopy',
    [src, dest, '/E', '/COPY:DAT', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/nc', '/ns', '/np'],
    {encoding: 'utf8'},
  );
  const code = r.status ?? 16;
  if (code >= 8) {
    throw new Error(`robocopy failed ${src} -> ${dest} exit=${code}\n${r.stderr || r.stdout || ''}`);
  }
  return code;
}

/**
 * Ensure dest is a real directory copy of src (not a junction to absolute path).
 * If dest already exists as a non-reparse directory, leave it.
 */
export function materializeOrReuse(dest, src, {ensureDir} = {}) {
  if (typeof ensureDir === 'function') ensureDir(path.dirname(dest));
  else fs.mkdirSync(path.dirname(dest), {recursive: true});

  if (fs.existsSync(dest)) {
    if (isReparse(dest)) {
      const tmp = `${dest}._portable_${Date.now()}`;
      robocopyTree(src, tmp);
      removeJunctionOnly(dest);
      fs.renameSync(tmp, dest);
      return {ok: true, reused: false, method: 'materialized-existing-junction', source: src};
    }
    return {ok: true, reused: true, method: 'existing-portable'};
  }

  const tmp = `${dest}._portable_${Date.now()}`;
  try {
    robocopyTree(src, tmp);
    fs.renameSync(tmp, dest);
    return {ok: true, reused: false, method: 'portable-copy', source: src};
  } catch (e) {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, {recursive: true, force: true});
    return {ok: false, stderr: String(e?.message || e)};
  }
}
