'use strict';

const path = require('path');
const { globSync } = require('tinyglobby');

/**
 * globby.sync subset used by solidity-coverage: file paths only, relative to cwd unless a
 * pattern is absolute. Windows separators are normalized because glob syntax only accepts `/`.
 * @param {string | string[]} patterns
 * @param {{ cwd?: string, absolute?: boolean }} [options]
 * @returns {string[]}
 */
function sync(patterns, options = {}) {
  const list = (Array.isArray(patterns) ? patterns : [patterns]).map((pattern) =>
    path.sep === '\\' ? pattern.replace(/\\/g, '/') : pattern,
  );
  return globSync(list, {
    cwd: options.cwd,
    absolute: options.absolute ?? list.some((pattern) => path.isAbsolute(pattern)),
    onlyFiles: true,
  });
}

module.exports = { sync };
