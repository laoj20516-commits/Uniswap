'use strict';

const { isAbsolute, normalize, sep } = require('path');

const SPEC_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'resolutions'];

/**
 * Package-relative directories referenced by `file:` specs in package.json. The frozen
 * yarn.lock records these paths, so a standalone copy must ship them at the same location.
 * Paths that escape the package root are rejected: a standalone dist cannot carry them.
 */
function localFileSpecPaths(packageJson) {
  const paths = new Set();
  for (const field of SPEC_FIELDS) {
    const specs = packageJson[field];
    if (!specs || typeof specs !== 'object') continue;
    for (const [name, spec] of Object.entries(specs)) {
      if (typeof spec !== 'string' || !spec.startsWith('file:')) continue;
      const relative = normalize(spec.slice('file:'.length));
      const escapesRoot = relative === '..' || relative.startsWith(`..${sep}`);
      if (!relative || relative === '.' || isAbsolute(relative) || escapesRoot) {
        throw new Error(`${field}.${name} must reference a directory inside the package: ${spec}`);
      }
      paths.add(relative);
    }
  }
  return [...paths];
}

module.exports = { localFileSpecPaths };
