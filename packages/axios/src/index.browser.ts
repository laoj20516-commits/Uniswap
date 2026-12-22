/**
 * Browser / webpack / extension entry: static ESM import from vendored axios.
 * Avoids `require(...axios.cjs)` here — webpack’s CommonJS interop often yields a shape
 * where `pickAxiosStatic` never sees `.create` (runtime error in bundle.js).
 *
 * Pure Node continues to use `index.ts` (require of dist/node/axios.cjs).
 */
import { exportStaticNamedRuntime } from './exportStaticNamed'
import { installNormalizeRelativeRequestUrl } from './normalizeRelativeRequestUrl'
import vendorAxios from '../vendor/axios/dist/esm/axios.js'

const axios = vendorAxios
installNormalizeRelativeRequestUrl(axios)

export default axios
export { axios }

const named = exportStaticNamedRuntime(axios)

export const Axios = named.Axios
export const AxiosError = named.AxiosError
export const AxiosHeaders = named.AxiosHeaders
export const HttpStatusCode = named.HttpStatusCode
export const CanceledError = named.CanceledError
export const CancelToken = named.CancelToken
export const Cancel = named.Cancel
export const isAxiosError = named.isAxiosError
export const isCancel = named.isCancel
export const all = named.all
export const spread = named.spread
export const mergeConfig = named.mergeConfig
export const toFormData = named.toFormData
export const formToJSON = named.formToJSON
export const getAdapter = named.getAdapter
export const VERSION = named.VERSION

export type Axios = InstanceType<typeof Axios>
export type AxiosError = InstanceType<typeof AxiosError>
export type AxiosHeaders = InstanceType<typeof AxiosHeaders>
export type CanceledError = InstanceType<typeof CanceledError>
export type Cancel = InstanceType<typeof Cancel>
export type CancelToken = InstanceType<typeof CancelToken>
export type HttpStatusCode = (typeof HttpStatusCode)[keyof typeof HttpStatusCode]

export type * from './typesPublic'

export { normalizeRelativeRequestPath } from './normalizeRelativeRequestUrl'
