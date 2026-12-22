import 'test-utils/msw/jestMswNodePolyfills'
import { setupServer } from 'msw/node'
import { createCurrencyListGraphqlMswHandlers } from 'test-utils/msw/currencyListGraphqlMswHandlers'

/** MSW server for SearchModal CurrencyList suites (GraphQL over HTTP, no Apollo `MockedProvider`). */
export const currencyListGraphqlMswServer = setupServer(...createCurrencyListGraphqlMswHandlers())
