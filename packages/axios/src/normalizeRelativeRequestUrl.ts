import type { AxiosStatic, InternalAxiosRequestConfig } from './types'

/**
 * 将「无前导 `/`」的相对路径规范为以 `/` 开头，便于与 `baseURL` 合并及下游路径匹配。
 * 不改动绝对 URL（http(s)、协议相对、`data:`/`blob:` 等）。
 */
export function normalizeRelativeRequestPath(url: string): string {
  if (url === '') {
    return url
  }
  if (url.startsWith('/')) {
    return url
  }
  if (/^https?:\/\//i.test(url)) {
    return url
  }
  if (url.startsWith('//')) {
    return url
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    return url
  }
  return `/${url}`
}

function normalizeConfigUrl(config: InternalAxiosRequestConfig): void {
  const u = config.url
  if (typeof u !== 'string' || u.length === 0) {
    return
  }
  const next = normalizeRelativeRequestPath(u)
  if (next !== u) {
    config.url = next
  }
}

function attachRequestInterceptor(instance: Pick<AxiosStatic, 'interceptors'>): void {
  instance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    normalizeConfigUrl(config)
    return config
  })
}

/**
 * 为默认实例及 `create()` 产出的实例挂上请求拦截器（先于业务侧后续注册的拦截器执行）。
 */
export function installNormalizeRelativeRequestUrl(axiosStatic: AxiosStatic): void {
  attachRequestInterceptor(axiosStatic)

  const originalCreate = axiosStatic.create.bind(axiosStatic)
  axiosStatic.create = function patchedCreate(...args: Parameters<typeof originalCreate>) {
    const instance = originalCreate(...args)
    attachRequestInterceptor(instance)
    return instance
  } as typeof originalCreate
}
