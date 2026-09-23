import { useEffect, useState } from 'react'
import { SWAP_FORM_DEBOUNCE_TIME_MS } from 'uniswap/src/features/transactions/swap/constants'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { IndicativeTrade, Trade } from 'uniswap/src/features/transactions/swap/types/trade'

export function useDebouncedTrade(): Trade | IndicativeTrade | undefined {
  const {
    derivedSwapInfo: { trade },
  } = useSwapFormContext()
  const [debouncedTrade, setDebouncedTrade] = useState<Trade | IndicativeTrade>()

  useEffect(() => {
    const handler = setTimeout(() => {
      if (trade.trade) {
        setDebouncedTrade(trade.trade)
      } else if (trade.indicativeTrade) {
        setDebouncedTrade(trade.indicativeTrade)
      } else if (!trade.isLoading) {
        setDebouncedTrade(undefined)
      }
    }, SWAP_FORM_DEBOUNCE_TIME_MS)

    return (): void => {
      clearTimeout(handler)
    }
  }, [trade.indicativeTrade, trade.isLoading, trade.trade])

  return debouncedTrade
}
