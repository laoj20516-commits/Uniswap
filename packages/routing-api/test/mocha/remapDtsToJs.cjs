'use strict'

/**
 * tsx may follow tsconfig paths that historically pointed at `*.d.ts`.
 * Never execute declaration files at runtime — remap to sibling JS/CJS.
 */
const fs = require('fs')
const Module = require('module')

const orig = Module._resolveFilename
Module._resolveFilename = function patchedResolveFilename(request, parent, isMain, options) {
  const resolved = orig.call(this, request, parent, isMain, options)
  if (typeof resolved !== 'string' || !/\.d\.(cts|ts)$/i.test(resolved)) {
    return resolved
  }
  const candidates = [
    resolved.replace(/\.d\.cts$/i, '.cjs'),
    resolved.replace(/\.d\.ts$/i, '.js'),
    resolved.replace(/\.d\.ts$/i, '.cjs'),
    resolved.replace(/\.d\.cts$/i, '.js'),
  ]
  for (const candidate of candidates) {
    if (candidate !== resolved && fs.existsSync(candidate)) {
      return candidate
    }
  }
  return resolved
}
