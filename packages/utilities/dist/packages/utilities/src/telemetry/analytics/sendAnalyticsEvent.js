/**
 * sendAnalyticsEvent - @uniswap/analytics API compatible
 *
 * Provides the same API as @uniswap/analytics.sendAnalyticsEvent for consistent
 * event logging across web and React Native. Uses platform-specific analytics
 * implementation (analytics.web.ts / analytics.native.ts).
 *
 * Use this instead of importing from @uniswap/analytics when you need:
 * - React Native support (@uniswap/analytics is web-only)
 * - Custom transport, testnet mode, or other features from utilities/analytics
 *
 * @example
 *   import { sendAnalyticsEvent } from 'utilities/src/telemetry/analytics/sendAnalyticsEvent'
 *   import { SharedEventName } from '@uniswap/analytics-events'
 *   sendAnalyticsEvent(SharedEventName.ELEMENT_CLICKED, { element: 'submit-button' })
 *
 * @see @uniswap/analytics sendAnalyticsEvent
 * @see packages/utilities/src/telemetry/README.md
 */
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { analytics } from 'utilities/src/telemetry/analytics/analytics';
/**
 * Log an analytics event. API-compatible with @uniswap/analytics.sendAnalyticsEvent.
 */
export function sendAnalyticsEvent(eventName, eventProperties) {
    analytics.sendEvent(eventName, eventProperties ?? {});
}
//# sourceMappingURL=sendAnalyticsEvent.js.map