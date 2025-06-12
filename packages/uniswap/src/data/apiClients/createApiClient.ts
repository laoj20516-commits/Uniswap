import { uniswapUrls } from 'uniswap/src/constants/urls'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { isMobileApp } from 'utilities/src/platform'
import axios, { InternalAxiosRequestConfig } from 'axios';
import { getCsrfToken, setCsrfToken } from '../../utils/csrf';

export const BASE_UNISWAP_HEADERS = {
  'x-request-source': REQUEST_SOURCE,
  'x-app-version': getVersionHeader(),
  ...(isMobileApp ? { Origin: uniswapUrls.apiOrigin } : {}),
}

export function createAxiosApiClient() {
  const instance = axios.create({
    baseURL: '/api/uniswap',
    headers: BASE_UNISWAP_HEADERS,
    withCredentials: true,
    timeout: 10000
  });

  // 请求拦截器
  instance.interceptors.request.use(
    async (config) => {
      try {
        // 获取并设置 CSRF Token
        const csrfToken = await getCsrfToken();
        if (csrfToken) {
          config.headers['X-CSRF-Token'] = csrfToken;
        }

        // 设置认证令牌
        const authToken = localStorage.getItem('auth_token');
        if (authToken) {
          config.headers['Authorization'] = `Bearer ${authToken}`;
        }

        // 根据 URL 设置不同的 baseURL
        if (config.url?.includes('/unitags')) {
          config.baseURL = '/api/unitags';
        } else if (config.url?.includes('/trading')) {
          config.baseURL = '/api/trading';
        }

        // 设置 Uniswap API 头部
        config.headers['x-request-source'] = 'web';
        config.headers['x-app-version'] = '1.0.0';
        config.headers['Origin'] = 'https://app.uniswap.org';

        return config;
      } catch (error) {
        console.error('请求拦截器错误:', error);
        return Promise.reject(error);
      }
    },
    (error) => {
      console.error('请求拦截器错误:', error);
      return Promise.reject(error);
    }
  );

  // 响应拦截器
  instance.interceptors.response.use(
    (response) => response,
    async (error) => {
      // 处理认证错误
      if (error.response?.status === 401) {
        localStorage.removeItem('auth_token');
      }

      // 处理 CSRF Token 错误
      if (error.response?.status === 403) {
        try {
          await getCsrfToken();
          if (error.config) {
            return instance(error.config);
          }
        } catch {
          // 忽略刷新错误
        }
      }

      return Promise.reject(error);
    }
  );

  return instance;
}

type StandardFetchOptions = Parameters<typeof fetch>[1]

type CustomOptions = StandardFetchOptions & {
  params?: Record<string, string | number | boolean | undefined | null>
  on404?: () => void
}

interface ApiClientConfig {
  headers?: Record<string, string>
  isBackendApi?: boolean
}

interface ExtendedAxiosRequestConfig extends InternalAxiosRequestConfig {
  isBackendApi?: boolean;
}

export function createApiClient(baseUrl: string, config?: ApiClientConfig) {
  if (typeof baseUrl !== 'string') {
    throw new Error(`createApiClient: baseUrl must be a string, got ${typeof baseUrl}`);
  }
  const isUniswapApi = baseUrl.includes('interface.gateway.uniswap.org')

  const axiosInstance = axios.create({
    baseURL: isUniswapApi ? '/api/proxy' : baseUrl, // 使用代理
    headers: {
      'Content-Type': 'application/json',
      'x-request-source': 'uniswap-interface',
      'x-app-version': process.env.REACT_APP_VERSION || '0.0.0',
      ...(config?.headers || {}),
    },
    withCredentials: false,
  })

  // 添加请求拦截器
  axiosInstance.interceptors.request.use(
    async (config: ExtendedAxiosRequestConfig) => {
      if (isUniswapApi) {
        // 为 Uniswap API 请求添加原始 URL
        config.headers['X-Original-URL'] = baseUrl + config.url
      }

      // 只对后端 API 请求添加 CSRF Token
      if (config.isBackendApi) {
        const token = await getCsrfToken()
        if (token) {
          config.headers['X-CSRF-Token'] = token
        }
      }
      return config
    },
    (error) => {
      return Promise.reject(error)
    }
  )

  // 添加响应拦截器
  axiosInstance.interceptors.response.use(
    (response) => {
      // 从响应头中获取新的 CSRF Token
      const newToken = response.headers['x-csrf-token']
      if (newToken) {
        setCsrfToken(newToken)
      }
      return response
    },
    (error) => {
      if (error.response?.status === 403 && error.response?.headers['x-csrf-token']) {
        setCsrfToken(error.response.headers['x-csrf-token'])
      }
      // 使用 FetchError 封装错误
      return Promise.reject(new FetchError(error.message))
    }
  )

  return axiosInstance
}


