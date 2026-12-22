/**
 * Prepend local security / Foundry / Python tool dirs onto process.env.PATH.
 * Used by batch verification and static security so operators need not
 * manually export PATH each session.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

function existingDirs(entries) {
  return entries.filter((entry) => {
    try {
      return Boolean(entry) && fs.existsSync(entry);
    } catch {
      return false;
    }
  });
}

function localToolPaths(root = process.cwd()) {
  const home = os.homedir();
  const nodeDir = path.dirname(process.execPath);
  return existingDirs([
    path.join(root, 'tools', 'bin'),
    path.join(home, 'AppData', 'Roaming', 'Python', 'Python310', 'Scripts'),
    path.join(home, 'AppData', 'Roaming', 'Python', 'Python312', 'Scripts'),
    path.join(home, '.local', 'bin'),
    path.join(home, '.foundry', 'bin'),
    'C:\\Program Files\\Python310',
    'C:\\Program Files\\Python310\\Scripts',
    'C:\\Program Files\\Python312',
    'C:\\Program Files\\Python312\\Scripts',
    nodeDir,
  ]);
}

function prependLocalToolPath(root = process.cwd()) {
  const entries = localToolPaths(root);
  if (entries.length === 0) return entries;
  const sep = path.delimiter;
  process.env.PATH = [...entries, process.env.PATH || ''].join(sep);
  return entries;
}

module.exports = {
  localToolPaths,
  prependLocalToolPath,
};
