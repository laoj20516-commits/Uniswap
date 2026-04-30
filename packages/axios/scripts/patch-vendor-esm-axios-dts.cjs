#!/usr/bin/env node
/**
 * Re-apply TypeScript declarations for the vendored ESM bundle after `git subtree pull`.
 * Upstream may omit this file or ship a default-only .d.ts; our wrapper expects named
 * exports + default typed as AxiosStatic (must match dist/esm/axios.js).
 */
const fs = require('fs')
const path = require('path')

const TARGET = path.join(__dirname, '..', 'vendor', 'axios', 'dist', 'esm', 'axios.d.ts')

const CONTENTS = `/**
 * Declarations for the vendored ESM bundle (\`axios.js\`).
 * The JS file exports both \`default\` and the same named members as \`AxiosStatic\`;
 * this file must mirror that so TS matches runtime (avoids "only default" module typing).
 *
 * Regenerate: yarn workspace @laotl5342/axios vendor:patch-esm-dts
 * (runs automatically after vendor:subtree-add / vendor:subtree-pull.)
 */
import type { AxiosStatic } from '../../index.js'

declare const axios: AxiosStatic

export default axios

export const Axios: AxiosStatic['Axios']
export const AxiosError: AxiosStatic['AxiosError']
export const AxiosHeaders: AxiosStatic['AxiosHeaders']
export const HttpStatusCode: AxiosStatic['HttpStatusCode']
export const CanceledError: AxiosStatic['CanceledError']
export const CancelToken: AxiosStatic['CancelToken']
export const Cancel: AxiosStatic['Cancel']
export const isAxiosError: AxiosStatic['isAxiosError']
export const isCancel: AxiosStatic['isCancel']
export const all: AxiosStatic['all']
export const spread: AxiosStatic['spread']
export const mergeConfig: AxiosStatic['mergeConfig']
export const toFormData: AxiosStatic['toFormData']
export const formToJSON: AxiosStatic['formToJSON']
export const getAdapter: AxiosStatic['getAdapter']
export const VERSION: AxiosStatic['VERSION']
`

function main() {
  fs.mkdirSync(path.dirname(TARGET), { recursive: true })
  fs.writeFileSync(TARGET, CONTENTS, 'utf8')
  console.log('Wrote', path.relative(path.join(__dirname, '..', '..', '..'), TARGET))
}

main()
