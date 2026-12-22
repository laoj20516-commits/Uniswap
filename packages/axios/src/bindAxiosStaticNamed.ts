import type { AxiosStatic } from './types'

export type AxiosStaticNamed = Pick<
  AxiosStatic,
  | 'Axios'
  | 'AxiosError'
  | 'AxiosHeaders'
  | 'HttpStatusCode'
  | 'CanceledError'
  | 'CancelToken'
  | 'Cancel'
  | 'isAxiosError'
  | 'isCancel'
  | 'all'
  | 'spread'
  | 'mergeConfig'
  | 'toFormData'
  | 'formToJSON'
  | 'getAdapter'
  | 'VERSION'
>

/** Named exports that mirror upstream `axios` package (same as ESM bundle surface). */
export function bindAxiosStaticNamed(a: AxiosStatic): AxiosStaticNamed {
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
