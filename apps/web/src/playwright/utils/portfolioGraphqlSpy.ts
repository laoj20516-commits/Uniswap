import type { Page, Request } from '@playwright/test'
import { expect } from '@playwright/test'
import { isPlaywrightGraphqlRequestUrl } from 'playwright/fixtures/graphql'

function isPortfolioBalancesRequest(request: Request): boolean {
  if (request.method() !== 'POST' || !isPlaywrightGraphqlRequestUrl(request.url())) {
    return false
  }
  try {
    const body = JSON.parse(request.postData() ?? 'null') as { operationName?: string }
    return body.operationName === 'PortfolioBalances'
  } catch {
    return false
  }
}

/**
 * Counts in-flight / completed `PortfolioBalances` GraphQL requests without blocking the route.
 * Prefer {@link waitUntilIdle} over wall-clock sleeps when asserting prefetch settle.
 */
export function trackPortfolioBalancesRequests(page: Page): {
  getCount: () => number
  getInFlight: () => number
  waitUntilIdle: (timeoutMs: number) => Promise<number>
  dispose: () => void
} {
  let count = 0
  let inFlight = 0

  const onRequest = (request: Request) => {
    if (!isPortfolioBalancesRequest(request)) {
      return
    }
    count += 1
    inFlight += 1
  }

  const onRequestDone = (request: Request) => {
    if (!isPortfolioBalancesRequest(request)) {
      return
    }
    inFlight = Math.max(0, inFlight - 1)
  }

  page.on('request', onRequest)
  page.on('requestfinished', onRequestDone)
  page.on('requestfailed', onRequestDone)

  return {
    getCount: () => count,
    getInFlight: () => inFlight,
    waitUntilIdle: async (timeoutMs: number) => {
      await expect
        .poll(() => count > 0 && inFlight === 0, {
          timeout: timeoutMs,
          intervals: [25, 50, 100, 200],
        })
        .toBe(true)
      return count
    },
    dispose: () => {
      page.off('request', onRequest)
      page.off('requestfinished', onRequestDone)
      page.off('requestfailed', onRequestDone)
    },
  }
}
