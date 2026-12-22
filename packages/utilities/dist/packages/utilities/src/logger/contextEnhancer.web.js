import { getBrowserDatadogRum } from 'utilities/src/logger/datadog/browserDatadogSdkLazy';
export function logContextUpdate(contextName, newState, _isDatadogEnabled) {
    if (__DEV__) {
        return;
    }
    getBrowserDatadogRum()?.addAction(contextName, {
        data: {
            newState,
        },
    });
}
//# sourceMappingURL=contextEnhancer.web.js.map