import { NumberType } from 'utilities/src/format/types'
import type { FormatNumberOrStringInput } from 'uniswap/src/features/language/formatter'

/**
 * Lightweight fallback for upstream PoolDetails subscript price formatting.
 */
export function formatPriceWithSubscript({
  price,
  formatNumberOrString,
  numberType = NumberType.TokenNonTx,
}: {
  price: number
  locale?: string
  formatNumberOrString: (input: FormatNumberOrStringInput) => string
  numberType?: NumberType
  subscriptThreshold?: number
  maxSigDigits?: number
}): string {
  return formatNumberOrString({
    value: price,
    type: numberType,
  })
}
