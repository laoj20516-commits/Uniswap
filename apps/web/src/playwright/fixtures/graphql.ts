// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { test as base, type Page, type Response, type Route } from '@playwright/test'
import path from 'path'
import { Mocks } from 'playwright/mocks/mocks'
import { GRAPHQL_E2E_RESPONSE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { captureE2eIssueTraceOnFailure } from 'playwright/utils/e2eIssueTraceSnapshot'
import { getGraphqlHttpMountPath } from 'uniswap/src/utils/graphqlHttpPath'
import { addPlaywrightBindingInitScript } from 'utilities/src/environment/playwrightBinding'
import { getLogger } from 'utilities/src/logger/logger'

type GraphqlFixture = {
  graphql: {
    /**
     * Intercepts a GraphQL operation and responds with a mock response.
     *
     * @param {string} operationName - The name of the GraphQL operation to intercept.
     * @param {string} mockPath - The path to the mock response file.
     * @param {Record<string, unknown>} [variables] - Optional variables to match against the request.
     *
     * If no variables are provided, all operations with the specified operationName will match and return the mock response.
     * If variables are provided, the request will only match if all variables match (case insensitive).
     */
    intercept: (
      operationName: string,
      mockPath: string,
      variables?: Record<string, unknown>,
    ) => Promise<void>
    waitForResponse: (operationName: string) => Promise<void>
  }
  interceptLongRunning: void
  /** Captures in-app trace/issue snapshot to run diary on test failure. */
  e2eIssueTrace: void
}

export type PlaywrightGraphqlClient = GraphqlFixture['graphql']

type InterceptConfig = {
  mockPath: string
  variables?: Record<string, unknown>
}

/** One or more stubs per operation — variable-matched TokenWeb (UNI + USDT) can coexist. */
const interceptConfigs = new Map<string, InterceptConfig[]>()

function interceptVariablesMatch(
  configVariables: Record<string, unknown>,
  requestVariables: Record<string, unknown>,
): boolean {
  return Object.keys(configVariables).every(
    (key) =>
      requestVariables[key]?.toString().toLowerCase() ===
      configVariables[key]?.toString().toLowerCase(),
  )
}

function sameInterceptVariables(
  a: Record<string, unknown> | undefined,
  b: Record<string, unknown> | undefined,
): boolean {
  if (!a && !b) {
    return true
  }
  if (!a || !b) {
    return false
  }
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) {
    return false
  }
  return aKeys.every(
    (key) => a[key]?.toString().toLowerCase() === b[key]?.toString().toLowerCase(),
  )
}

function getGraphqlRoutePostData(request: {
  postData?: () => string | null
  postDataBuffer?: () => Buffer | null
}): string | null {
  const buffer = request.postDataBuffer?.()
  if (buffer && buffer.length > 0) {
    return buffer.toString('utf-8')
  }
  return request.postData?.() ?? null
}

/** 与 setupProxy / `getGraphqlHttpMountPath` 一致：生产 gateway + 本地 localhost/127.0.0.1 同源 GraphQL 路径 */
export function isPlaywrightGraphqlRequestUrl(url: string | URL): boolean {
  try {
    const u = typeof url === 'string' ? new URL(url) : url
    const p = u.pathname.replace(/\/$/, '') || '/'
    const gqlPath = getGraphqlHttpMountPath().replace(/\/$/, '') || '/'
    if (!p.endsWith(gqlPath)) {
      return false
    }
    const h = u.hostname.toLowerCase()
    if (h === 'localhost' || h === '127.0.0.1') {
      return true
    }
    if (h.endsWith('uniswap.org')) {
      return true
    }
    return false
  } catch {
    return false
  }
}

export const test = base.extend<GraphqlFixture>({
  page: async ({ page }, use) => {
    // Runs for every spec using this `test` export (including merged `testWithAnvil`), not only
    // when the `graphql` fixture is requested — required for wagmi mock auto-connect.
    await addPlaywrightBindingInitScript(page)
    await use(page)
  },

  async graphql({ page }, use) {
    interceptConfigs.clear()

    const intercept = async (
      operationName: string,
      mockPath: string,
      variables?: Record<string, unknown>,
    ) => {
      const next: InterceptConfig = { mockPath, variables }
      // Catch-all (no variables) replaces the whole list — legacy single-stub contract.
      if (!variables) {
        interceptConfigs.set(operationName, [next])
        return
      }
      const existing = interceptConfigs.get(operationName) ?? []
      const withoutCatchAll = existing.filter((config) => config.variables !== undefined)
      const idx = withoutCatchAll.findIndex((config) =>
        sameInterceptVariables(config.variables, variables),
      )
      if (idx >= 0) {
        withoutCatchAll[idx] = next
      } else {
        withoutCatchAll.push(next)
      }
      interceptConfigs.set(operationName, withoutCatchAll)
    }

    const waitForResponse = async (operationName: string) => {
      // Match on request (postData available) then await that request's response —
      // response-phase postDataBuffer is often empty in Playwright (false 30s timeouts).
      const request = await page.waitForRequest(
        (req) => {
          if (!isPlaywrightGraphqlRequestUrl(req.url())) {
            return false
          }
          const postData = getGraphqlRoutePostData(req)
          return postDataHasOperationName(postData, operationName)
        },
        { timeout: GRAPHQL_E2E_RESPONSE_TIMEOUT_MS },
      )
      const response = await request.response()
      if (!response) {
        throw new Error(`GraphQL ${operationName}: request observed but response missing`)
      }
    }

    const graphqlRouteHandler = async (route: Route) => {
      const request = route.request()
      const postData = getGraphqlRoutePostData(request)
      if (!postData) {
        return route.continue()
      }

      try {
        const { operationName, variables } = JSON.parse(postData)
        const configs = interceptConfigs.get(operationName) ?? []

        for (const config of configs) {
          if (config.variables) {
            if (
              variables &&
              typeof variables === 'object' &&
              interceptVariablesMatch(config.variables, variables as Record<string, unknown>)
            ) {
              const mockFile = path.isAbsolute(config.mockPath)
                ? config.mockPath
                : path.resolve(__dirname, config.mockPath)
              return route.fulfill({ path: mockFile })
            }
          } else {
            const mockFile = path.isAbsolute(config.mockPath)
              ? config.mockPath
              : path.resolve(__dirname, config.mockPath)
            return route.fulfill({ path: mockFile })
          }
        }

        return route.continue()
      } catch (error) {
        // eslint-disable-next-line no-console
        getLogger().debug('graphql', 'intercept', 'GraphQL intercept error:', error)
        return route.continue()
      }
    }

    await page.route((url) => isPlaywrightGraphqlRequestUrl(url), graphqlRouteHandler)

    await use({ intercept, waitForResponse })
  },
  // Intercept long running graphql requests here:
  interceptLongRunning: [
    // eslint-disable-next-line no-empty-pattern
    async ({ graphql }, use) => {
      graphql.intercept('PortfolioBalances', Mocks.PortfolioBalances.test_wallet)
      await use(undefined)
    },
    { auto: true },
  ],
  e2eIssueTrace: [
    // eslint-disable-next-line no-empty-pattern
    async ({ page, request, baseURL }, use, testInfo) => {
      await use(undefined)
      const tracePath = await captureE2eIssueTraceOnFailure(page, request, testInfo, baseURL ?? '')
      if (tracePath) {
        // eslint-disable-next-line no-console -- E2E failure diagnostics for CI / local trace
        getLogger().warn('graphql', 'e2eIssueTrace', 'Wrote E2E trace snapshot', { tracePath })
      }
    },
    { auto: true },
  ],
})

function postDataHasOperationName(postData: string | null | undefined, name: string): boolean {
  if (!postData) {
    return false
  }
  try {
    const { operationName } = JSON.parse(postData) as { operationName?: string }
    return operationName === name
  } catch {
    return false
  }
}

/**
 * Same stub as `interceptLongRunning` → `PortfolioBalances` in this file’s fixture. Specs that use
 * `test` from `@playwright/test` only (avoiding `playwright/fixtures/index` → Anvil/sdk-core) must
 * call this or the account header stays in Apollo loading (no `TestID.PortfolioBalance`).
 *
 * **DevTools Network:** POST to GraphQL path (`getGraphqlHttpMountPath()`); Payload
 * `"operationName":"PortfolioBalances"`; Response 200 + `data.portfolios`. Pending/failed → loading UI.
 */
export async function stubPortfolioBalancesGraphql(page: Page): Promise<void> {
  await addPlaywrightBindingInitScript(page)

  await page.route(
    (url) => isPlaywrightGraphqlRequestUrl(url),
    async (route: Route) => {
      const postData = getGraphqlRoutePostData(route.request())
      if (!postData) {
        await route.continue()
        return
      }
      try {
        const { operationName } = JSON.parse(postData) as { operationName?: string }
        if (operationName === 'PortfolioBalances') {
          await route.fulfill({ path: Mocks.PortfolioBalances.test_wallet })
          return
        }
      } catch {
        // continue
      }
      await route.continue()
    },
  )
}

/**
 * Waits for `PortfolioBalances` GraphQL to finish with HTTP 200 (pair with `stubPortfolioBalancesGraphql`).
 *
 * Match on **request** (`postData` / `postDataBuffer`), then await that request's response —
 * same contract as `graphql.waitForResponse` above. Response-phase `request().postData()` is often
 * empty for `route.fulfill` (GetStarted.localStub diary: PortfolioBalances 200 in network, waiter
 * hung until test timeout).
 */
export async function waitForPortfolioBalancesResponse(
  page: Page,
  options?: { timeout?: number },
): Promise<Response> {
  const timeout = options?.timeout ?? GRAPHQL_E2E_RESPONSE_TIMEOUT_MS
  const request = await page.waitForRequest(
    (req) => {
      if (!isPlaywrightGraphqlRequestUrl(req.url())) {
        return false
      }
      return postDataHasOperationName(getGraphqlRoutePostData(req), 'PortfolioBalances')
    },
    { timeout },
  )
  const response = await request.response()
  if (!response) {
    throw new Error('PortfolioBalances: request observed but response missing')
  }
  if (response.status() !== 200) {
    throw new Error(`PortfolioBalances: expected HTTP 200, got ${response.status()}`)
  }
  return response
}
