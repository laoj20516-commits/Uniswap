import { Percent } from '@uniswap/sdk-core'
import { DiscriminatedQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { SwapFee } from 'uniswap/src/features/transactions/swap/types/trade'
import { getLogger } from 'utilities/src/logger/logger'

function swapFeeFromPortionFields(quote: {
  portionAmount?: string | null
  portionBips?: number | null
  portionRecipient?: string | null
}): SwapFee | undefined {
  if (!quote.portionAmount || !quote.portionBips) {
    return undefined
  }
  return {
    recipient: quote.portionRecipient ?? undefined,
    percent: new Percent(quote.portionBips, '10000'),
    amount: quote.portionAmount,
  }
}

export function getSwapFee(quoteResponse?: DiscriminatedQuoteResponse): SwapFee | undefined {
  const quote = quoteResponse?.quote

  if (!quote) {
    return undefined
  }

  const aggregatedOutputs = 'aggregatedOutputs' in quote ? quote.aggregatedOutputs : undefined
  const swapper = 'swapper' in quote ? quote.swapper : undefined

  // Legacy quotes without aggregatedOutputs still use portion* fields (WALL-5756).
  if (!aggregatedOutputs || !swapper) {
    return swapFeeFromPortionFields(quote)
  }

  // Production shape is authoritative when aggregatedOutputs is present: never fall back to
  // portion* for incomplete rows (that masked backend payload bugs).
  // UL fee = first output whose recipient is a concrete address other than the swapper.
  const ulFees = aggregatedOutputs.filter(
    (output) =>
      typeof output.recipient === 'string' &&
      output.recipient.length > 0 &&
      output.recipient.toLowerCase() !== String(swapper).toLowerCase(),
  )

  if (ulFees.length > 1) {
    getLogger().error(new Error('Multiple UL fees found in quote'), {
      tags: {
        file: 'getSwapFee.ts',
        function: 'getSwapFee',
      },
      extra: { ulFees, quote },
    })
  }

  const ulFee = ulFees[0]

  if (!ulFee?.bps || !ulFee?.amount) {
    return undefined
  }

  return {
    recipient: ulFee.recipient,
    percent: new Percent(ulFee.bps, '10000'),
    amount: ulFee.amount,
  }
}
