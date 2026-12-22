/**
 * 初始化 OpenAPI 配置
 * 在开发环境中，将 OpenAPI.BASE 设置为本地代理路径
 * 配置 OpenAPI.HEADERS 和 OpenAPI.TOKEN 以支持 API key 和自定义 headers
 *
 * 注意：这个文件不会被自动生成覆盖，可以安全地手动编辑
 */
import { OpenAPI } from 'uniswap/src/data/tradingApi/__generated__/core/OpenAPI'
import { config } from 'uniswap/src/config'
import { createApiClient } from 'uniswap/src/data/apiClients/createApiClient'
import { getLogger } from 'utilities/src/logger/logger'

// 在开发环境中，如果配置了 tradingApiUrlOverride，使用它作为 BASE
// 否则保持默认的生产环境 URL
const isTestEnv = process.env.NODE_ENV === 'test'
const isDevelopment =
  process.env.NODE_ENV === 'development' ||
  (typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))

// 仅在实际浏览器里打日志；Jest / Node 单测不应刷屏，且 jsdom 下 isDevelopment 常为 true 但无 override 时不应误报「生产环境」
const allowInitOpenApiLog =
  typeof window !== 'undefined' && !isTestEnv && process.env.JEST_WORKER_ID === undefined

if (isDevelopment && config.tradingApiUrlOverride) {
  // 开发环境：使用本地代理路径
  // 确保 BASE 包含 /v1 前缀（如果 tradingApiUrlOverride 不包含）
  const baseUrl = config.tradingApiUrlOverride
  OpenAPI.BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`

  if (allowInitOpenApiLog) {
    getLogger().info(
      'initOpenAPI',
      'init',
      '开发环境：已设置 OpenAPI.BASE',
      { base: OpenAPI.BASE, override: baseUrl },
    )
  }
} else if (!isDevelopment) {
  // 非本地/非 development NODE_ENV：使用默认 Gateway URL（OpenAPI.BASE 已在生成代码里设置）
  if (allowInitOpenApiLog) {
    getLogger().info('initOpenAPI', 'init', '生产环境：使用默认 OpenAPI.BASE', {
      base: OpenAPI.BASE,
    })
  }
}

// 配置 OpenAPI.HEADERS 以支持 API key 和自定义 headers
// 这些 headers 会被添加到所有请求中
const defaultHeaders: Record<string, string> = {
  'Content-Type': 'application/json',
  'x-request-source': 'uniswap-interface',
  'x-app-version': process.env.REACT_APP_VERSION || '0.0.0',
}

if (config.tradingApiKey) {
  defaultHeaders['x-api-key'] = config.tradingApiKey
}

// 设置 OpenAPI.HEADERS 为一个函数，以便在每次请求时动态获取最新的 headers
OpenAPI.HEADERS = async (): Promise<Record<string, string>> => {
  const headers = { ...defaultHeaders }

  // Playwright E2E: FE↔backend diary correlation (same as createApiClient interceptor)
  if (process.env.REACT_APP_PLAYWRIGHT_E2E === '1' || process.env.PLAYWRIGHT_E2E === '1') {
    const requestId = `fe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
    headers['x-request-id'] = requestId
    headers['x-correlation-id'] = requestId
  }

  // 可以在这里添加动态 headers，例如从 localStorage 获取的 token
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  return headers
}

// 创建一个配置好的 axios 实例，用于生成的 Service 类
// 这个实例会被注入到 __request 函数中
// 注意：__request 函数已经使用 OpenAPI.BASE 构建完整 URL，所以这里 baseURL 应该为空字符串
// 或者使用一个不包含路径的 baseURL，避免路径重复
const configuredAxiosClient = createApiClient('', {
  headers: defaultHeaders,
  isBackendApi: false,
})

// 导出配置好的 axios 实例，供生成的 Service 类使用
// 注意：由于生成的 Service 类内部调用 __request 时没有传入 axiosClient，
// 我们需要通过修改 axios 的默认实例或者创建一个包装层来解决这个问题
export { configuredAxiosClient }
