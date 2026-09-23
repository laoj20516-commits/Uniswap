// eslint-disable-next-line check-file/no-index
import { test as anvilTest } from 'playwright/fixtures/anvil'
import { test as graphqlTest } from 'playwright/fixtures/graphql'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { mergeTests, expect } from '@playwright/test'

// eslint-disable-next-line no-restricted-syntax
export { expect }

/**
 * Specs that mutate shared local Anvil (`127.0.0.1:8545`) must use this merged fixture.
 * Kept separate from `playwright/fixtures` so smoke tests (Buy, Limit, App) do not load `anvil.ts` at import time.
 */
export const testWithAnvil = mergeTests(graphqlTest, anvilTest)
