/** Winston custom levels: `http` (3) is more verbose than `info` (2). */
const LEVELS_THAT_INCLUDE_HTTP = new Set(['http', 'verbose', 'debug', 'silly'])

/**
 * Playwright run diary (`PLAYWRIGHT_RUN_DIR/logs/backend.log`) should include per-request
 * `requestLogger` lines (`log.http`). At configured `info`/`warn`/`error` those are filtered out.
 */
export function resolvePlaywrightDiaryLogLevel(configuredLevel: string | undefined): string {
  const level = (configuredLevel || 'info').toLowerCase().trim()
  if (LEVELS_THAT_INCLUDE_HTTP.has(level)) {
    return level
  }
  return 'http'
}
