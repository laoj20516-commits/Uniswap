/**
 * Shared bridgeService test env — matches production quiet startup:
 * - `env.ts` skips bootstrap logs when BACKEND_CLI_QUIET_STARTUP=1
 * - `graphql.ts` skips config console when NODE_ENV=test
 *
 * Import this module first in every bridgeService*.test.ts (before bridgeService).
 */
process.env.BACKEND_CLI_QUIET_STARTUP = '1'
