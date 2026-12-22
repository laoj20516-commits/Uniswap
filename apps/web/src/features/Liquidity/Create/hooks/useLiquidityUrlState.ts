import { usePriceRangeContext } from 'pages/Pool/Positions/create/CreatePositionContext'
import type { PriceRangeState } from '~/features/Liquidity/Create/types'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getValidAddress } from 'uniswap/src/utils/addresses'

function parseHookFromSearchParams(searchParams: URLSearchParams): string | undefined {
  const hookAddr = searchParams.get('hook')
  if (!hookAddr) {
    return undefined
  }
  return getValidAddress(hookAddr, true, false) ?? undefined
}

/**
 * Bridges local create PriceRangeContext into the upstream D3 chart URL-state hook shape,
 * and exposes the checksummed `?hook=` address for V4 create.
 */
export function useLiquidityUrlState(): { priceRangeState: PriceRangeState; hook?: string } {
  const { priceRangeState } = usePriceRangeContext()
  const [searchParams] = useSearchParams()
  const hook = parseHookFromSearchParams(searchParams)
  return { priceRangeState, hook }
}

/** Write the current create-position hook back to `?hook=` (checksummed); clear the param when unset. */
export function useSyncHookToUrl(hook?: string): void {
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    const checksummed = hook ? getValidAddress(hook, true, false) : undefined
    const current = searchParams.get('hook')

    if (!checksummed) {
      if (!current) {
        return
      }
      const next = new URLSearchParams(searchParams)
      next.delete('hook')
      setSearchParams(next, { replace: true })
      return
    }

    if (current === checksummed) {
      return
    }
    const next = new URLSearchParams(searchParams)
    next.set('hook', checksummed)
    setSearchParams(next, { replace: true })
  }, [hook, searchParams, setSearchParams])
}

export function parseLiquidityHookParam(value?: string | null): string | undefined {
  if (!value) {
    return undefined
  }
  return getValidAddress(value, true, false) ?? undefined
}
