import { bindAxiosStaticNamed, type AxiosStaticNamed } from './bindAxiosStaticNamed'
import type { AxiosStatic } from './types'

/** Runtime named exports from configured axios (non-class helpers). */
export function exportStaticNamedRuntime(a: AxiosStatic): AxiosStaticNamed {
  const named = bindAxiosStaticNamed(a)
  return {
    Axios: named.Axios,
    AxiosHeaders: named.AxiosHeaders,
    HttpStatusCode: named.HttpStatusCode,
    CancelToken: named.CancelToken,
    Cancel: named.Cancel,
    isAxiosError: named.isAxiosError,
    isCancel: named.isCancel,
    all: named.all,
    spread: named.spread,
    mergeConfig: named.mergeConfig,
    toFormData: named.toFormData,
    formToJSON: named.formToJSON,
    getAdapter: named.getAdapter,
    VERSION: named.VERSION,
    AxiosError: named.AxiosError,
    CanceledError: named.CanceledError,
  }
}
