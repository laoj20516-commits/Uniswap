/**
 * Browser / webpack / extension entry: static ESM import from vendored axios.
 * Avoids `require(...axios.cjs)` here — webpack’s CommonJS interop often yields a shape
 * where `pickAxiosStatic` never sees `.create` (runtime error in bundle.js).
 *
 * Pure Node continues to use `index.ts` (require of dist/node/axios.cjs).
 */
import { bindAxiosStaticNamed } from './bindAxiosStaticNamed'
import { installNormalizeRelativeRequestUrl } from './normalizeRelativeRequestUrl'
import vendorAxios from '../vendor/axios/dist/esm/axios.js'

const axios = vendorAxios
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
