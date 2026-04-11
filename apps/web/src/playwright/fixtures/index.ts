// eslint-disable-next-line check-file/no-index
import { test as anvilTest } from 'playwright/fixtures/anvil'
import { test as graphqlTest } from 'playwright/fixtures/graphql'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { mergeTests } from '@playwright/test'
// eslint-disable-next-line no-restricted-syntax, @typescript-eslint/no-restricted-imports
export * from '@playwright/test'

/**
 * Default E2E `test`: GraphQL route mocks only. Safe with multiple Playwright workers.
 */
export const test = graphqlTest

/**
 * Specs that mutate shared local Anvil (`127.0.0.1:8545`) must use this merged fixture instead of {@link test}.
 */
export const testWithAnvil = mergeTests(graphqlTest, anvilTest)
