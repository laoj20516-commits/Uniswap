import type { AxiosStatic } from './types'

/** Named exports that mirror upstream `axios` package (same as ESM bundle surface). */
export function bindAxiosStaticNamed(a: AxiosStatic) {
  return {
    Axios: a.Axios,
    AxiosError: a.AxiosError,
    AxiosHeaders: a.AxiosHeaders,
    HttpStatusCode: a.HttpStatusCode,
    CanceledError: a.CanceledError,
    CancelToken: a.CancelToken,
    Cancel: a.Cancel,
    isAxiosError: a.isAxiosError,
    isCancel: a.isCancel,
    all: a.all,
    spread: a.spread,
    mergeConfig: a.mergeConfig,
    toFormData: a.toFormData,
    formToJSON: a.formToJSON,
    getAdapter: a.getAdapter,
    VERSION: a.VERSION,
  }
}
