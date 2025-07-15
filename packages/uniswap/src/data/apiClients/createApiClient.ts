import axios, {
  type AxiosResponse,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { isMobileApp } from 'utilities/src/platform'
import { getCsrfToken, setCsrfToken } from 'uniswap/src/utils/csrf'

export const BASE_UNISWAP_HEADERS = {
  'x-request-source': REQUEST_SOURCE,
  'x-app-version': getVersionHeader(),
  ...(isMobileApp ? { Origin: uniswapUrls.apiOrigin } : {}),
}

export function createAxiosApiClient(): ReturnType<typeof axios.create> {
  const instance = axios.create({
    baseURL: '/api/uniswap',
    headers: BASE_UNISWAP_HEADERS,
    withCredentials: true,
    timeout: 10_000,
  })

  instance.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
      const csrf = await getCsrfToken()
      if (csrf) {
        config.headers['X-CSRF-Token'] = csrf
      }

      const token = localStorage.getItem('auth_token')
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }

      if (config.url?.includes('/unitags')) {
        config.baseURL = '/api/unitags'
      } else if (config.url?.includes('/trading')) {
        config.baseURL = '/api/trading'
      }

      if (config.url?.startsWith('/api/')) {
        console.warn('[createAxiosApiClient] 请求路径已包含 /api，可能会导致重复前缀:', config.url);
        console.warn('[createAxiosApiClient] 建议改为:', config.url.replace('/api/', '/'));
      }

      return config
    },
    (err: unknown) => Promise.reject(err as Error),
  )

  instance.interceptors.response.use(
    (res: AxiosResponse) => res,
    async (err: unknown) => {
      const { response, config } = err as { response?: { status: number }; config?: unknown }
      if (response?.status === 401) {
        localStorage.removeItem('auth_token')
      }
      if (response?.status === 403) {
        try {
          await getCsrfToken()
          if (config) {
            return instance(config)
          }
        } catch {
          /* ignore */
        }
      }
      return Promise.reject(err as Error)
    },
  )

  return instance
}

export function createApiClient(baseUrl: string, cfg?: {
  headers?: Record<string, string>
  isBackendApi?: boolean
}): ReturnType<typeof axios.create> {
  if (typeof baseUrl !== 'string') {
    throw new Error(`createApiClient: baseUrl must be a string, got ${typeof baseUrl}`)
  }

  const isUniswapApi = baseUrl.includes('interface.gateway.uniswap.org')

  const client = axios.create({
    baseURL: isUniswapApi ? '/api/proxy' : baseUrl,
    headers: {
      'Content-Type': 'application/json',
      'x-request-source': 'uniswap-interface',
      'x-app-version': process.env.REACT_APP_VERSION || '0.0.0',
      ...cfg?.headers,
    },
    withCredentials: false,
  })

  client.interceptors.request.use(
    async (config: InternalAxiosRequestConfig & { isBackendApi?: boolean }) => {
      if (isUniswapApi) {
        config.headers['X-Original-URL'] = baseUrl + config.url
      }
      if (config.isBackendApi) {
        const csrf = await getCsrfToken()
        if (csrf) {
          config.headers['X-CSRF-Token'] = csrf
        }
      }
      return config
    },
    (err) => Promise.reject(err),
  )

  client.interceptors.response.use(
    (res) => {
      const newToken = res.headers['x-csrf-token']
      if (newToken) {
        setCsrfToken(newToken)
      }
      return res
    },
    (err) => {
      if (err.response?.status === 403 && err.response?.headers['x-csrf-token']) {
        setCsrfToken(err.response.headers['x-csrf-token'])
      }
      return Promise.reject(new FetchError(err.message))
    },
  )

  return client
}

export default { createApiClient }



