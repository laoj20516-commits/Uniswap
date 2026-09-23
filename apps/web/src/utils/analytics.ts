import { isNodeProductionEnv } from 'utilities/src/environment/nodeProcessEnv'
import { getLogger } from 'utilities/src/logger/logger'

// 性能指标类型
export type MetricType = 'pageview' | 'click' | 'transaction' | 'error'

// 性能指标接口
interface Metric {
  type: MetricType
  name: string
  value?: number
  tags?: Record<string, string>
  timestamp?: number
}

// 性能监控配置
const ANALYTICS_CONFIG = {
  enabled: isNodeProductionEnv(),
  endpoint: process.env['NEXT_PUBLIC_ANALYTICS_ENDPOINT'],
  sampleRate: 1.0,
}

// 性能指标收集
export const trackMetric = (metric: Metric) => {
  if (!ANALYTICS_CONFIG.enabled) {
    return
  }

  const data = {
    ...metric,
    timestamp: metric.timestamp ?? Date.now(),
    environment: process.env.NODE_ENV,
  }

  // 实现指标上报逻辑
  getLogger().debug('analytics', 'trackMetric', '[Analytics]', data)
}

// 页面访问跟踪
export const trackPageView = (path: string) => {
  trackMetric({
    type: 'pageview',
    name: 'page_view',
    tags: { path },
  })
}

// 点击事件跟踪
export const trackClick = (element: string, action: string) => {
  trackMetric({
    type: 'click',
    name: 'element_click',
    tags: { element, action },
  })
}

// 交易跟踪
export const trackTransaction = (hash: string, status: string) => {
  trackMetric({
    type: 'transaction',
    name: 'transaction',
    tags: { hash, status },
  })
}

// 错误跟踪
export const trackError = (error: Error, context: string) => {
  trackMetric({
    type: 'error',
    name: 'error',
    tags: {
      message: error.message,
      context,
      stack: error.stack ?? 'No stack trace available',
    },
  })
}

// 统一埋点函数，后续可无缝切换第三方埋点SDK
export function trackEvent(event: string, data?: Record<string, any>) {
  if (!isNodeProductionEnv()) {
    getLogger().debug('analytics', 'trackEvent', '[埋点]', { event, data })
  }
}
