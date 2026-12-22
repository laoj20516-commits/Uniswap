'use strict';
/**
 * Load built @tronlink/core (extension-core only). Android/iOS cores are never loaded into Node.
 * Prefer package resolution; fall back to the vendored dist for the workspace-excluded package.
 */
const path = require('node:path');
const fs = require('node:fs');

const VENDORED_DIST = path.resolve(
  __dirname,
  '../../upstream/tronlink/tronlink-extension-core/dist/commonjs/index.js',
);

function loadTronlinkCore() {
  try {
    return require('@tronlink/core');
  } catch (primary) {
    if (!fs.existsSync(VENDORED_DIST)) {
      const err = new Error(
        `@tronlink/core unavailable (${primary.message}); build upstream/tronlink/tronlink-extension-core first`,
      );
      err.cause = primary;
      throw err;
    }
    return require(VENDORED_DIST);
  }
}

module.exports = {loadTronlinkCore, VENDORED_DIST};
