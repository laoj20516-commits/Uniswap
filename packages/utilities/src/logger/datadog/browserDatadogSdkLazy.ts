/** Non-web bundles: Browser RUM SDK is not loaded. */
export function shouldSkipBrowserDatadogSdkLoad(): boolean {
  return true
}

export function getBrowserDatadogRum(): typeof import('@datadog/browser-rum').datadogRum | null {
  return null
}

export function getBrowserDatadogLogs(): typeof import('@datadog/browser-logs').datadogLogs | null {
  return null
}

export function getBrowserDatadogErrorBoundary(): typeof import('@datadog/browser-rum-react').ErrorBoundary | null {
  return null
}
