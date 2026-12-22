import { Routing } from 'uniswap/src/data/tradingApi/__generated__/index'

/** Across Protocol Ethereum SpokePool (mainnet). See https://docs.across.to/reference/contract-addresses */
const ACROSS_ETHEREUM_SPOKE_POOL = '0x5c7BCd6E7De5423a257D81B442095A1a6ced35C5' as const

export function isUniswapX<T extends { routing: Routing }>(
  obj: T,
): obj is T & {
  routing: Routing.DUTCH_V2 | Routing.DUTCH_V3 | Routing.DUTCH_LIMIT | Routing.PRIORITY
} {
  return (
    obj.routing === Routing.DUTCH_V2 ||
    obj.routing === Routing.DUTCH_V3 ||
    obj.routing === Routing.DUTCH_LIMIT ||
    obj.routing === Routing.PRIORITY
  )
}

export function isClassic<T extends { routing: Routing }>(
  obj: T,
): obj is T & { routing: Routing.CLASSIC } {
  return obj.routing === Routing.CLASSIC
}

export function isBridge<T extends { routing: Routing }>(
  obj: T,
): obj is T & { routing: Routing.BRIDGE } {
  return obj.routing === Routing.BRIDGE
}

export const ACROSS_DAPP_INFO = {
  name: 'Across API',
  address: ACROSS_ETHEREUM_SPOKE_POOL,
  icon: 'https://protocol-icons.s3.amazonaws.com/icons/across.jpg',
}
