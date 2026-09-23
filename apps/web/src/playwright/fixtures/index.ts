/* eslint-disable check-file/no-index, @typescript-eslint/no-restricted-imports, no-restricted-syntax -- Playwright fixture entry; intentional barrel */
export * from '@playwright/test'
export { test } from './graphql'
export { testWithAnvil } from './testWithAnvil'

/**
 * Default E2E `test`: GraphQL route mocks only. Safe with multiple Playwright workers.
 * Does **not** import `anvil.ts` (avoids `@uniswap/sdk-core` / Babel on graphql-only specs).
 *
 * Specs that mutate shared local Anvil (`127.0.0.1:8545`) must use {@link testWithAnvil}.
 */
