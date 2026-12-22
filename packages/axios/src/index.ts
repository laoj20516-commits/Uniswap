/**
 * Runtime loads vendored upstream build (no npm `axios` / `axios-vendor` dependency → no alias loop).
 * Source tree: `vendor/axios` @ https://github.com/axios/axios (currently v1.10.0).
 *
 * - Browser / extension bundles: `dist/browser/axios.cjs` (XHR).
 * - Jest (including jsdom): `dist/node/axios.cjs` when `JEST_WORKER_ID` is set (HTTP stack, nock-friendly).
 *   Build selection is implemented in `shouldUseNodeAxios.cjs` so consumer Babel never inlines `process.env`.
 * - Pure Node (no `window`, e.g. backend if wired to this package): `dist/node/axios.cjs`.
 * - React Native (no `window`, `navigator.product === 'ReactNative'`): browser build (aligns with upstream `react-native` export).
 */
import { bindAxiosStaticNamed } from './bindAxiosStaticNamed'
import { installNormalizeRelativeRequestUrl } from './normalizeRelativeRequestUrl'
import type { AxiosStatic } from './types'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- runtime CJS; see file header
const shouldUseNodeAxiosCjs = require('./shouldUseNodeAxios.cjs') as () => boolean

function hasCreate(x: unknown): x is AxiosStatic {
  return x != null && typeof (x as { create?: unknown }).create === 'function'
}

function pickAxiosStatic(root: unknown): AxiosStatic | null {
  let cur: unknown = root
  for (let i = 0; i < 12; i++) {
    if (hasCreate(cur)) {
      return cur
    }
    if (cur == null) {
      break
    }
    const t = typeof cur
    if (t !== 'object' && t !== 'function') {
      break
    }
    const d = (cur as { default?: unknown }).default
    if (d === undefined) {
      break
    }
    cur = d
  }
  return null
}

function loadAxios(): AxiosStatic {
  const mod = (
    shouldUseNodeAxiosCjs()
      ? require('../vendor/axios/dist/node/axios.cjs')
      : require('../vendor/axios/dist/browser/axios.cjs')
  ) as unknown
  const ok = pickAxiosStatic(mod)
  if (ok) {
    return ok
  }
  throw new Error('@laotl5342/axios: vendor axios CJS did not expose .create')
}

const axios = loadAxios()
// Vendored Node build still defaults to `adapter: ['xhr', 'http', 'fetch']`. Under Jest+jsdom,
// `XMLHttpRequest` exists so XHR wins and bypasses Node `http`/`https` (nock never sees traffic).
if (shouldUseNodeAxiosCjs()) {
  axios.defaults.adapter = axios.getAdapter(['http'])
}
installNormalizeRelativeRequestUrl(axios)

export default axios
export { axios }

export const {
  Axios,
  AxiosError,
  AxiosHeaders,
  HttpStatusCode,
  CanceledError,
  CancelToken,
  Cancel,
  isAxiosError,
  isCancel,
  all,
  spread,
  mergeConfig,
  toFormData,
  formToJSON,
  getAdapter,
  VERSION,
} = bindAxiosStaticNamed(axios)

export { normalizeRelativeRequestPath } from './normalizeRelativeRequestUrl'
export type * from './types'
