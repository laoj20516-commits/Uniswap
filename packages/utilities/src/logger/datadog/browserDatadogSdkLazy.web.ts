/**
 * Avoid top-level `import '@datadog/browser-*'` so CRA Fast Refresh does not re-run SDK `defineGlobal`
 * (console: "SDK is loaded more than once"). Production loads SDK on first use via `require`.
 */
import { isLocalDatadogObservabilityMode } from 'utilities/src/logger/datadog/isLocalDatadog'

declare const __DEV__: boolean | undefined

/** CRA dev / Fast Refresh: skip loading SDK modules (they register globals on import). */
export function shouldSkipBrowserDatadogSdkLoad(): boolean {
  if (isLocalDatadogObservabilityMode()) {
    return true
  }
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    return true
  }
  return false
}

export function getBrowserDatadogRum(): typeof import('@datadog/browser-rum').datadogRum | null {
  if (shouldSkipBrowserDatadogSdkLoad()) {
    return null
  }
   
  const rumModule = require('@datadog/browser-rum') as typeof import('@datadog/browser-rum')
  return rumModule.datadogRum
}

export function getBrowserDatadogLogs(): typeof import('@datadog/browser-logs').datadogLogs | null {
  if (shouldSkipBrowserDatadogSdkLoad()) {
    return null
  }
   
  const logsModule = require('@datadog/browser-logs') as typeof import('@datadog/browser-logs')
  return logsModule.datadogLogs
}

let cachedDatadogErrorBoundary: typeof import('@datadog/browser-rum-react').ErrorBoundary | undefined

export function getBrowserDatadogErrorBoundary(): typeof import('@datadog/browser-rum-react').ErrorBoundary | null {
  if (shouldSkipBrowserDatadogSdkLoad()) {
    return null
  }
  if (!cachedDatadogErrorBoundary) {
     
    cachedDatadogErrorBoundary = (
      require('@datadog/browser-rum-react') as typeof import('@datadog/browser-rum-react')
    ).ErrorBoundary
  }
  return cachedDatadogErrorBoundary
}
