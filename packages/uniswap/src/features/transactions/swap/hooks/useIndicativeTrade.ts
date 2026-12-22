import { Currency } from '@uniswap/sdk-core'
import { useMemo } from 'react'
import { useTradingApiQuoteQuery } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiQuoteQuery'
import {
  QuoteRequest,
  RoutingPreference,
} from 'uniswap/src/data/tradingApi/__generated__/index'
import {
  IndicativeTrade,
  mapDiscriminatedQuoteToIndicativeResponse,
} from 'uniswap/src/features/transactions/swap/types/trade'
import { getLogger } from 'utilities/src/logger/logger'

interface UseIndicativeTradeParams {
  quoteRequestArgs?: QuoteRequest
  currencyIn?: Currency | null
  currencyOut?: Currency | null
  skip?: boolean
}

/**
 * Fast swap-form preview via POST `/v1/quote` with `routingPreference=FASTEST`
 * (official: AMM CLASSIC only — UniswapX is not considered). Replaces deprecated `/v1/indicative_quote`.
 * Does not pass `protocols` (OpenAPI: protocols may only pair with BEST_PRICE).
 */
export function useIndicativeTrade({
  quoteRequestArgs,
  currencyIn,
  currencyOut,
  skip,
}: UseIndicativeTradeParams): {
  trade: IndicativeTrade | undefined
  isLoading: boolean
} {
  const params: QuoteRequest | undefined = useMemo(() => {
    if (
      !quoteRequestArgs?.type ||
      !quoteRequestArgs.amount ||
      !quoteRequestArgs.tokenIn ||
      !quoteRequestArgs.tokenOut ||
      !quoteRequestArgs.swapper ||
      quoteRequestArgs.tokenInChainId === undefined ||
      quoteRequestArgs.tokenOutChainId === undefined
    ) {
      return undefined
    }
    return {
      type: quoteRequestArgs.type,
      amount: quoteRequestArgs.amount,
      tokenInChainId: quoteRequestArgs.tokenInChainId,
      tokenOutChainId: quoteRequestArgs.tokenOutChainId,
      tokenIn: quoteRequestArgs.tokenIn,
      tokenOut: quoteRequestArgs.tokenOut,
      swapper: quoteRequestArgs.swapper,
      routingPreference: RoutingPreference.FASTEST,
    }
  }, [
    quoteRequestArgs?.amount,
    quoteRequestArgs?.tokenInChainId,
    quoteRequestArgs?.tokenOutChainId,
    quoteRequestArgs?.tokenIn,
    quoteRequestArgs?.tokenOut,
    quoteRequestArgs?.swapper,
    quoteRequestArgs?.type,
  ])

  const enabled = Boolean(currencyIn && currencyOut && !skip && params)

  const { data, isLoading } = useTradingApiQuoteQuery({
    params: enabled && params ? { ...params, v4Enabled: true } : undefined,
  })

  return useMemo(() => {
    if (!data || !currencyIn || !currencyOut || !params) {
      return { trade: undefined, isLoading }
    }

    const validatedResponse = mapDiscriminatedQuoteToIndicativeResponse(data, {
      tokenIn: params.tokenIn ?? '',
      tokenOut: params.tokenOut ?? '',
      tokenInChainId: params.tokenInChainId as number,
      tokenOutChainId: params.tokenOutChainId as number,
      type: params.type,
    })

    if (!validatedResponse) {
      return { trade: undefined, isLoading }
    }

    try {
      const trade = new IndicativeTrade({ quote: validatedResponse, currencyIn, currencyOut })
      return { trade, isLoading }
    } catch (error) {
      getLogger().error(error, {
        tags: { file: 'useIndicativeTrade.ts', function: 'useIndicativeTrade' },
      })
      return { trade: undefined, isLoading: false }
    }
  }, [currencyIn, currencyOut, data, isLoading, params])
}
