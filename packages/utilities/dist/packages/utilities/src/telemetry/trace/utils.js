import { getLogger } from 'utilities/src/logger/logger';
import { isWeb } from 'utilities/src/platform';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { analytics } from 'utilities/src/telemetry/analytics/analytics';
/**
 * Given a set of child element and action props, returns a spreadable
 * object of the event handlers augmented with telemetry logging.
 */
export function getEventHandlers(child, consumedProps, triggers, eventName, element, properties) {
    const eventHandlers = {};
    for (const event of triggers) {
        eventHandlers[event] = (eventHandlerArgs) => {
            const props = child.props;
            const pressHandler = typeof props.onPress === 'function'
                ? props.onPress
                : undefined;
            const domHandler = typeof props[event] === 'function' ? props[event] : undefined;
            // Web Trace uses onClick; Tamagui / RN-web typically expose onPress only.
            const originalHandler = domHandler ?? (isWeb && event === 'onClick' ? pressHandler : undefined);
            if (!originalHandler) {
                getLogger().debug('trace/utils.ts', 'getEventHandlers', 'Found a null handler while logging an event', {
                    eventName,
                    ...consumedProps,
                    ...properties,
                });
            }
            originalHandler?.apply(child, [eventHandlerArgs]);
            // augment handler with analytics logging
            analytics.sendEvent(eventName, {
                element,
                ...consumedProps,
                ...properties,
            });
        };
    }
    // return a spreadable event handler object
    return eventHandlers;
}
//# sourceMappingURL=utils.js.map