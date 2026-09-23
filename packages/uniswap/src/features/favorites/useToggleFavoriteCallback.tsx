import { useCallback } from 'react'
import { useDispatch } from 'react-redux'
import { addFavoriteToken, removeFavoriteToken } from 'uniswap/src/features/favorites/slice'
import { MobileEventName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { useCurrencyInfo } from 'uniswap/src/features/tokens/useCurrencyInfo'
import { CurrencyId } from 'uniswap/src/types/currency'
import { currencyIdToAddress, currencyIdToChain } from 'uniswap/src/utils/currencyId'

export function useToggleFavoriteCallback(
  id: CurrencyId,
  isFavoriteToken: boolean,
  /** When set, skips GraphQL `useTokenQuery` — callers that already have token metadata (e.g. context menu rows) should pass this. */
  tokenName?: string,
): () => void {
  const dispatch = useDispatch()
  const tokenFromQuery = useCurrencyInfo(id, { skip: tokenName !== undefined })

  return useCallback(() => {
    if (isFavoriteToken) {
      dispatch(removeFavoriteToken({ currencyId: id.toLowerCase() }))
    } else {
      sendAnalyticsEvent(MobileEventName.FavoriteItem, {
        address: currencyIdToAddress(id.toLowerCase()),
        chain: currencyIdToChain(id) as number,
        type: 'token',
        name: tokenName ?? tokenFromQuery?.currency.name,
      })
      dispatch(addFavoriteToken({ currencyId: id.toLowerCase() }))
    }
  }, [dispatch, id, isFavoriteToken, tokenFromQuery, tokenName])
}
