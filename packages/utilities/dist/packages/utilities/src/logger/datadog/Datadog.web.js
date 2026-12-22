import { isTestEnv } from 'utilities/src/environment/env';
import { NotImplementedError } from 'utilities/src/errors';
import { getBrowserDatadogLogs, getBrowserDatadogRum, } from 'utilities/src/logger/datadog/browserDatadogSdkLazy';
import { isLocalDatadogObservabilityMode } from 'utilities/src/logger/datadog/isLocalDatadog';
import { pushLocalDatadog } from 'utilities/src/logger/datadog/localDatadogSink';
import { handleReduxAction } from 'utilities/src/logger/datadog/reduxUtils';
import { isExtension, isInterface } from 'utilities/src/platform';
export function logToDatadog(message, { level, ...options }) {
    if (isLocalDatadogObservabilityMode()) {
        pushLocalDatadog({
            type: 'log',
            ts: Date.now(),
            level,
            message,
            fileName: options.fileName,
            functionName: options.functionName,
            args: options.args,
        });
        return;
    }
    if (isTestEnv()) {
        return;
    }
    const datadogLogs = getBrowserDatadogLogs();
    if (!datadogLogs) {
        return;
    }
    if (isExtension) {
        datadogLogs.logger[level](message, { ...options, reduxState });
    }
    else {
        datadogLogs.logger[level](message, options);
    }
}
export function logWarningToDatadog(message, options) {
    if (isLocalDatadogObservabilityMode()) {
        pushLocalDatadog({
            type: 'log',
            ts: Date.now(),
            level: 'warn',
            message,
            fileName: options.fileName,
            functionName: options.functionName,
            args: options.args,
        });
        return;
    }
    if (isTestEnv()) {
        return;
    }
    const datadogLogs = getBrowserDatadogLogs();
    if (!datadogLogs) {
        return;
    }
    datadogLogs.logger.warn(message, { ...options, ...(isExtension ? { reduxState } : {}) });
}
export function logErrorToDatadog(error, context) {
    if (isLocalDatadogObservabilityMode()) {
        pushLocalDatadog({
            type: 'error',
            ts: Date.now(),
            name: error.name,
            message: error.message,
            stack: error.stack,
            context,
        });
        return;
    }
    if (isTestEnv()) {
        return;
    }
    if (isExtension || isInterface) {
        const datadogRum = getBrowserDatadogRum();
        datadogRum?.addError(error, { ...context, reduxState });
        return;
    }
    const datadogLogs = getBrowserDatadogLogs();
    if (!datadogLogs) {
        return;
    }
    datadogLogs.logger.error(error.message, {
        error: {
            kind: error.name,
            stack: error.stack,
        },
        ...context,
    });
}
let localUnhandledRejectionAttached = false;
export function attachUnhandledRejectionHandler() {
    if (isLocalDatadogObservabilityMode()) {
        if (typeof window === 'undefined' || localUnhandledRejectionAttached) {
            return;
        }
        localUnhandledRejectionAttached = true;
        window.addEventListener('unhandledrejection', (event) => {
            const r = event.reason;
            let detail;
            try {
                detail =
                    typeof r === 'string'
                        ? r
                        : r instanceof Error
                            ? r.message
                            : JSON.stringify(r, replaceJsonError);
            }
            catch {
                detail = '[unserializable rejection reason]';
            }
            pushLocalDatadog({
                type: 'log',
                ts: Date.now(),
                level: 'error',
                message: `unhandledrejection: ${detail}`,
                args: [r],
            });
        });
        return;
    }
    throw new NotImplementedError('attachUnhandledRejectionHandler');
}
function replaceJsonError(_k, v) {
    if (v instanceof Error) {
        return { name: v.name, message: v.message, stack: v.stack };
    }
    return v;
}
export async function setAttributesToDatadog(attributes) {
    if (isLocalDatadogObservabilityMode()) {
        pushLocalDatadog({ type: 'attributes', ts: Date.now(), attributes: { ...attributes } });
        return;
    }
    throw new NotImplementedError('setAttributes');
}
let reduxState;
// Inspired by Sentry createReduxEnhancer
// https://github.com/getsentry/sentry-javascript/blob/master/packages/react/src/redux.ts
export function createDatadogReduxEnhancer({ shouldLogReduxState, }) {
    if (isLocalDatadogObservabilityMode()) {
        return (next) => (reducer, initialState) => {
            const enhancedReducer = (state, action) => {
                const newState = reducer(state, action);
                const { isAction, reduxStateToLog } = handleReduxAction({
                    action,
                    newState,
                    shouldLogState: shouldLogReduxState(newState),
                });
                if (reduxStateToLog) {
                    reduxState = reduxStateToLog;
                }
                if (isAction) {
                    pushLocalDatadog({
                        type: 'rum_action',
                        ts: Date.now(),
                        name: `Redux Action: ${action.type}`,
                        payload: action,
                    });
                }
                return newState;
            };
            return next(enhancedReducer, initialState);
        };
    }
    return (next) => (reducer, initialState) => {
        const enhancedReducer = (state, action) => {
            const newState = reducer(state, action);
            const { isAction, reduxStateToLog } = handleReduxAction({
                action,
                newState,
                shouldLogState: shouldLogReduxState(newState),
            });
            if (reduxStateToLog) {
                reduxState = reduxStateToLog;
            }
            /* Log action to Datadog */
            if (isAction) {
                getBrowserDatadogRum()?.addAction(`Redux Action: ${action.type}`, action);
            }
            return newState;
        };
        return next(enhancedReducer, initialState);
    };
}
//# sourceMappingURL=Datadog.web.js.map