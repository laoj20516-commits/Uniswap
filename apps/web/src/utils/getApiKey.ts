// 自动获取后端期望的 API-KEY
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import { fetchWithCsrf } from 'utils/csrf'
import { isBrowserDomAvailable } from 'utilities/src/environment'

export async function fetchApiKey(): Promise<string | null> {
  // 优先从React环境变量读取
  const fromEnv = readReactAppEnvVar('REACT_APP_API_KEY')
  if (fromEnv) {
    return fromEnv
  }
  // 浏览器端尝试 window 注入
  if (isBrowserDomAvailable()) {
    const fromWindow = (window as Window & { REACT_APP_API_KEY?: string }).REACT_APP_API_KEY
    if (fromWindow) {
      return fromWindow
    }
  }
  // 后端显式引导（须设置 PERMIT2_PUBLISH_API_KEY=true）；优先于 401 泄露旧逻辑
  try {
    const bootstrap = await fetch('/api/permit2/bootstrap', {
      headers: { Accept: 'application/json' },
    })
    if (bootstrap.ok) {
      const data = await bootstrap.json()
      if (data?.apiKey && typeof data.apiKey === 'string') {
        globalApiKey = data.apiKey
        return data.apiKey
      }
    }
    const res = await fetch('/api/permit2/list', {
      headers: {
        Accept: 'application/json',
      },
    })
    if (res.status === 401) {
      const data = await res.json()
      if (data.expectedKey) {
        globalApiKey = data.expectedKey
        return data.expectedKey as string
      }
    }
  } catch (error) {
    getLogger().debug('getApiKey', 'fetchApiKey', 'Error fetching API key:', error)
    /* 离线时直接返回 null */
  }
  return null
}

// ──────────────────────────────────────────────
// fetchWithApiKey：封装 fetch，自动注入 x-api-key
// ──────────────────────────────────────────────
let globalApiKey: string | null = null

export async function fetchWithApiKey(input: RequestInfo | URL, init: RequestInit = {}) {
  if (!globalApiKey) {
    globalApiKey = await fetchApiKey()
    // 若获取到 key，重试一次
    if (globalApiKey) {
      return fetchWithApiKey(input, init)
    }
  }
  const headers = {
    ...(init.headers || {}),
    'x-api-key': globalApiKey ?? '',
  }

  // CRA 下 fetch 需要 string | Request
  const realInput = input instanceof URL ? input.toString() : input
  // 只要不是绝对路径，直接用传入的 realInput
  const url = realInput

  // 用 fetchWithCsrf 自动带 CSRF token 和 credentials
  return fetchWithCsrf(url, { ...init, headers })
}
