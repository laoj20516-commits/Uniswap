/**
 * V4 PoolKey 使用 address(0) 表示原生币；报价侧 `tokenInForPools` 多为 WETH。对齐方向判断。
 */
import {
  DEFAULT_NATIVE_ADDRESS,
  getNativeAndWrappedAddressesForPoolMatching,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'

const ZERO = '0x0000000000000000000000000000000000000000'

export function routeTokenMatchesV4PoolCurrency(chainId: number, routeToken: string, poolCurrency: string): boolean {
  const r = routeToken.trim().toLowerCase()
  const p = poolCurrency.trim().toLowerCase()
  if (!r || !p) {return false}
  if (r === p) {return true}
  const { nativeAddress, wrappedAddress } = getNativeAndWrappedAddressesForPoolMatching(chainId)
  const nat = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
  const defNat = DEFAULT_NATIVE_ADDRESS.toLowerCase()
  const poolIsNative = p === ZERO || p === nat || p === nativeAddress
  const routeIsNative = r === ZERO || r === nat || r === nativeAddress || r === defNat
  const poolIsWrapped = p === wrappedAddress
  const routeIsWrapped = r === wrappedAddress
  return (poolIsNative && routeIsWrapped) || (poolIsWrapped && routeIsNative) || (poolIsNative && routeIsNative)
}
