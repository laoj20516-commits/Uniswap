import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency } from '@uniswap/sdk-core'
import { serializeSwapStateToURLParameters } from 'state/swap/hooks'
import { WRAPPED_NATIVE_CURRENCY, nativeOnChain } from 'uniswap/src/constants/tokens'

export type WrappedNativeWarning = {
  wrappedToken: Currency
  nativeToken: Currency
  swapUrlParams: string
}

type OptionalCurrency = Currency | undefined

/**
 * V4 create-position guard: selecting wrapped native (e.g. WETH) blocks the step until user unwraps.
 * Returns undefined for non-wrapped pairs (e.g. USDC/DAI) or non-V4 flows.
 */
export function getWrappedNativeWarning(
  protocolVersion: ProtocolVersion,
  token0: OptionalCurrency,
  token1: OptionalCurrency,
): WrappedNativeWarning | undefined {
  if (protocolVersion !== ProtocolVersion.V4) {
    return undefined
  }

  const wethToken0 = token0 && WRAPPED_NATIVE_CURRENCY[token0.chainId]
  if (token0 && wethToken0?.equals(token0)) {
    const nativeToken = nativeOnChain(token0.chainId)
    return {
      wrappedToken: token0,
      nativeToken,
      swapUrlParams: serializeSwapStateToURLParameters({
        chainId: token0.chainId,
        inputCurrency: token0,
        outputCurrency: nativeToken,
      }),
    }
  }

  const wethToken1 = token1 && WRAPPED_NATIVE_CURRENCY[token1?.chainId]
  if (token1 && wethToken1?.equals(token1)) {
    const nativeToken = nativeOnChain(token1.chainId)
    return {
      wrappedToken: token1,
      nativeToken,
      swapUrlParams: serializeSwapStateToURLParameters({
        chainId: token1.chainId,
        inputCurrency: token1,
        outputCurrency: nativeToken,
      }),
    }
  }

  return undefined
}

export function selectTokensStepHasBlockingError({
  protocolVersion,
  token0,
  token1,
  isV4UnsupportedTokenSelected,
  fotErrorToken,
}: {
  protocolVersion: ProtocolVersion
  token0: OptionalCurrency
  token1: OptionalCurrency
  isV4UnsupportedTokenSelected: boolean
  fotErrorToken: unknown
}): boolean {
  return (
    isV4UnsupportedTokenSelected ||
    Boolean(getWrappedNativeWarning(protocolVersion, token0, token1)) ||
    Boolean(fotErrorToken)
  )
}
