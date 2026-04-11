import { type Page, type Route } from 'playwright/test'
import { uniswapUrls } from 'uniswap/src/constants/urls'

function createTradingApiStubHandler(modifyData?: (data: any) => any) {
  return async (route: Route) => {
    const request = route.request()
    const postData = request.postDataJSON()

    let modifiedData = {
      ...postData,
      // Disable transaction simulation because we can't actually simulate the transaction or it will fail
      // Because the TAPI uses the actual blockchain to simulate the transaction, whereas playwright is running an anvil fork
      simulateTransaction: false,
    }

    if (modifyData) {
      modifiedData = modifyData(modifiedData)
    }

    await route.continue({
      postData: JSON.stringify(modifiedData),
    })
  }
}

/**
 * Generic helper function to stub trading API endpoints and disable transaction simulation.
 * 本地 dev 下 tradingApiUrl 常为 `/api/trading`，需用 `**` + `/api/trading/...` glob 才能匹配 localhost:3000 完整 URL。
 */
export async function stubTradingApiEndpoint(
  page: Page,
  endpoint: string,
  modifyData?: (data: any) => any,
) {
  const handler = createTradingApiStubHandler(modifyData)
  const combined = `${uniswapUrls.tradingApiUrl}${endpoint}`
  if (combined.startsWith('http://') || combined.startsWith('https://')) {
    await page.route(combined, handler)
    return
  }
  const pathOnly = combined.startsWith('/') ? combined : `/${combined}`
  await page.route(`**${pathOnly}`, handler)
}

/**
 * Registers a route for an absolute URL or an app-relative path (e.g. `/api/trading` + `/v1/quote`).
 */
export async function routeApiPath(
  page: Page,
  resolvedUrl: string,
  handler: (route: Route) => void | Promise<void>,
) {
  if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
    await page.route(resolvedUrl, handler)
    return
  }
  const pathOnly = resolvedUrl.startsWith('/') ? resolvedUrl : `/${resolvedUrl}`
  await page.route(`**${pathOnly}`, handler)
}
