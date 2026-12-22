import { getBrowserDatadogRum } from 'utilities/src/logger/datadog/browserDatadogSdkLazy'

/**
 * 与 Datadog Browser RUM 公开 API 一致：`setUserProperty(key, property)` 写入 `@usr.<key>`。
 * @see https://docs.datadoghq.com/real_user_monitoring/browser/advanced_configuration/#user-session
 *
 * 在 `datadogRum.init` 之前（或仅存在精简桩的环境）SDK 可能尚未挂上 `setUserProperty`；
 * 此处将调用排入队列，在 {@link flushDatadogRumUserPropertyQueue}（于 `initializeDatadog` 内 `init` 之后）用真实 SDK 顺序刷出，语义与官方「init 后调用」一致。
 */
const pendingUserProperties = new Map<string, unknown>()

export function setDatadogRumUserProperty(key: string, property: unknown): void {
  const datadogRum = getBrowserDatadogRum()
  const impl = datadogRum?.setUserProperty
  if (typeof impl === 'function') {
    impl.call(datadogRum, key, property)
    return
  }
  pendingUserProperties.set(key, property)
}

/** 在 `datadogRum.init` 成功后调用，将队列中的属性交给官方 SDK。 */
export function flushDatadogRumUserPropertyQueue(): void {
  const datadogRum = getBrowserDatadogRum()
  const impl = datadogRum?.setUserProperty
  if (typeof impl !== 'function' || pendingUserProperties.size === 0) {
    return
  }
  for (const [key, property] of pendingUserProperties) {
    impl.call(datadogRum, key, property)
  }
  pendingUserProperties.clear()
}
