/* eslint-env node */
/**
 * Web Jest: force `utilities/src/...` to `.web.ts` / `.web.tsx` (webpack parity).
 * Implementation lives in {@link ./utilities-platform-module-name-mapper.cjs}.
 */
'use strict'

const { getUtilitiesWebModuleNameMapper } = require('./utilities-platform-module-name-mapper.cjs')

module.exports = {
  getUtilitiesWebModuleNameMapper,
}
