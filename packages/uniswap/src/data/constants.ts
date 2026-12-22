import { isAndroid, isExtension, isIOS } from 'utilities/src/platform'

/** 与 `apps/web/state/routing/slice.ts` 一致：报价路径 = `getUniswapGatewayDnsUrl() + ROUTING_API_PATH`（即 base + `/quote`）。 */
export const ROUTING_API_PATH = '/quote'

export const REQUEST_SOURCE = getRequestSource()

function getRequestSource(): string {
  if (isIOS) {
    return 'uniswap-ios'
  }
  if (isAndroid) {
    return 'uniswap-android'
  }
  if (isExtension) {
    return 'uniswap-extension'
  }
  return 'uniswap-web'
}

export { getVersionHeader } from './getVersionHeader'
