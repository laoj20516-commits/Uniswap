import { type Page, type Request, type Response, type Route } from '@playwright/test'
import path from 'node:path'
import { isPlaywrightGraphqlRequestUrl } from 'playwright/fixtures/graphql'
import { routeApiPath } from 'playwright/fixtures/tradingApi'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const SEARCH_TOKENS_CONNECT_PATH = '/v2/search.v1.SearchService/SearchTokens'

function getRequestPostData(request: {
  postData?: () => string | null
  postDataBuffer?: () => Buffer | null
}): string | null {
  const buffer = request.postDataBuffer?.()
  if (buffer && buffer.length > 0) {
    return buffer.toString('utf-8')
  }
  return request.postData?.() ?? null
}

function isTokenPickerSearchRequest(request: Request): boolean {
  if (request.method() !== 'POST') {
    return false
  }
  const url = request.url()
  if (url.includes(SEARCH_TOKENS_CONNECT_PATH)) {
    return true
  }
  if (!isPlaywrightGraphqlRequestUrl(url)) {
    return false
  }
  try {
    const postData = getRequestPostData(request)
    if (!postData) {
      return false
    }
    const parsed = JSON.parse(postData) as { operationName?: string }
    // Token picker: legacy SearchTokens (GQL) or SearchTokensWeb when shared search path is used.
    return parsed.operationName === 'SearchTokens' || parsed.operationName === 'SearchTokensWeb'
  } catch {
    return false
  }
}

function matchesTokenPickerSearchResponse(response: Response): boolean {
  return response.status() === 200 && isTokenPickerSearchRequest(response.request())
}

/**
 * Optional ConnectRPC SearchTokens stub (SearchRevamp / REST path).
 * Warm-stack E2E prefers live backend SearchTokens; use this only when offline/deterministic JSON is required.
 */
export async function stubConnectRestSearchTokens(
  page: Page,
  fixtureFileName: string,
): Promise<void> {
  const fixturePath = path.resolve(__dirname, fixtureFileName)
  await routeApiPath(page, `**${SEARCH_TOKENS_CONNECT_PATH}`, async (route: Route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      path: fixturePath,
    })
  })
}

/** Register listener then fill search — avoids missing debounced SearchTokens fired before wait. */
export async function fillTokenPickerSearchAndWait(
  page: Page,
  searchQuery: string,
  timeoutMs: number,
): Promise<void> {
  const search = page.getByTestId(TestID.ExploreSearchInput)
  // Request-phase match (postData available) then await response — same contract as Universal Search.
  const requestPromise = page.waitForRequest(isTokenPickerSearchRequest, { timeout: timeoutMs })
  await search.fill(searchQuery)
  const searchRequest = await requestPromise
  const response = await searchRequest.response()
  if (!response || response.status() !== 200) {
    throw new Error(
      `Token picker search failed: status=${response?.status() ?? 'no-response'} query=${searchQuery}`,
    )
  }
}

/** Wait for Connect SearchTokens (REST) or GraphQL SearchTokens after picker search input. */
export async function waitForTokenPickerSearchResponse(
  page: Page,
  timeoutMs: number,
): Promise<void> {
  await page.waitForResponse(matchesTokenPickerSearchResponse, { timeout: timeoutMs })
}
