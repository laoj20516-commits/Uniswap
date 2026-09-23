/**
 * Telemetry analytics — **integration barrel**.
 *
 * Re-exports use monorepo-absolute specifiers `utilities/src/telemetry/analytics/<module>` (no relative `./`)
 * so Jest, TypeScript, and bundlers share one resolution graph with the rest of `packages/utilities`.
 *
 * **`analytics` / `getAnalyticsAtomDirect`**: re-exported from `utilities/src/telemetry/analytics/analytics`;
 * bundlers resolve that entry to `analytics.web` / `analytics.native` via platform conditions (same as
 * `sendAnalyticsEvent`). Prefer importing from this module instead of deep paths.
 */

export { ApplicationTransport } from 'utilities/src/telemetry/analytics/ApplicationTransport'
export {
  ALLOW_ANALYTICS_ATOM_KEY,
  AMPLITUDE_NATIVE_TRACKING_OPTIONS,
  AMPLITUDE_SHARED_TRACKING_OPTIONS,
  ANONYMOUS_DEVICE_ID,
  ANONYMOUS_EVENT_NAMES,
  DUMMY_KEY,
  OriginApplication,
} from 'utilities/src/telemetry/analytics/constants'
export { generateAnalyticsLoggers } from 'utilities/src/telemetry/analytics/logging'
export { sendAnalyticsEvent } from 'utilities/src/telemetry/analytics/sendAnalyticsEvent'
export { getProcessedEvent } from 'utilities/src/telemetry/analytics/utils'
// Integration barrel must re-export the platform `analytics` entry; importing it here is intentional (not app-level usage).
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- barrel re-exports `analytics` / `getAnalyticsAtomDirect`
export { analytics, getAnalyticsAtomDirect } from 'utilities/src/telemetry/analytics/analytics'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- barrel re-exports shared types from `analytics`
export type {
  Analytics,
  TestnetModeConfig,
  UserPropertyValue,
} from 'utilities/src/telemetry/analytics/analytics'
