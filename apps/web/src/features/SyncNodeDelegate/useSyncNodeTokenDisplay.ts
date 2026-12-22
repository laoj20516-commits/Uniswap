import { useCallback } from 'react'
import { erc20Abi, formatUnits, type Address } from 'viem'
import { useReadContracts } from 'wagmi'

/** Formats raw token amounts for the disclosure; falls back to raw units until metadata loads. */
export function useSyncNodeTokenDisplay(
  token: Address | undefined,
  chainId: number,
): { symbol?: string; format: (raw: bigint) => string } {
  const { data } = useReadContracts({
    contracts: token
      ? [
          { address: token, abi: erc20Abi, functionName: 'decimals', chainId },
          { address: token, abi: erc20Abi, functionName: 'symbol', chainId },
        ]
      : [],
    query: { enabled: Boolean(token) },
  })
  const decimals = data?.[0]?.status === 'success' && typeof data[0].result === 'number' ? data[0].result : undefined
  const symbol = data?.[1]?.status === 'success' && typeof data[1].result === 'string' ? data[1].result : undefined

  const format = useCallback(
    (raw: bigint) =>
      decimals === undefined ? `${raw.toString()} (raw units)` : `${formatUnits(raw, decimals)}${symbol ? ` ${symbol}` : ''}`,
    [decimals, symbol],
  )
  return { symbol, format }
}
