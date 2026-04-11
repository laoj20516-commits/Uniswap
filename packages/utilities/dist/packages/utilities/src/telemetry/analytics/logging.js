import { isNonJestDev } from 'utilities/src/environment/constants';
import { getLogger } from 'utilities/src/logger/logger';
export function generateAnalyticsLoggers(fileName) {
    return {
        init(error) {
            getLogger().error(error, { tags: { file: fileName, function: 'init' } });
        },
        sendEvent(eventName, eventProperties) {
            if (isNonJestDev) {
                getLogger().info('analytics', 'sendEvent', `[Event: ${eventName}]`, eventProperties ?? {});
            }
        },
        setAllowAnalytics(allow) {
            if (isNonJestDev) {
                getLogger().info('analytics', 'setAnonymous', `user allows analytics: ${allow}`);
            }
        },
        flushEvents() {
            if (isNonJestDev) {
                getLogger().info('analytics', 'flushEvents', 'flushing analytics events');
            }
        },
        setUserProperty(property, value) {
            if (isNonJestDev) {
                getLogger().info('analytics', 'setUserProperty', `[Property: ${property}]: ${value}`);
            }
        },
    };
}
//# sourceMappingURL=logging.js.map