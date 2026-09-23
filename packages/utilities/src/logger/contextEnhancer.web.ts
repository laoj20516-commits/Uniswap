import { getBrowserDatadogRum } from 'utilities/src/logger/datadog/browserDatadogSdkLazy'

export function logContextUpdate(
  contextName: string,
  newState: unknown,
  _isDatadogEnabled: boolean,
): void {
  if (__DEV__) {
    return
  }
  getBrowserDatadogRum()?.addAction(contextName, {
    data: {
      newState,
    },
  })
}
