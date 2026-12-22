/**
 * Declarations for the vendored ESM bundle (`axios.js`).
 * The JS file exports both `default` and the same named members as `AxiosStatic`;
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
