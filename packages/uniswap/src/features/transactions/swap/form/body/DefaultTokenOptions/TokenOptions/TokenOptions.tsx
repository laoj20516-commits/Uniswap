import { TokenOptionItem } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/TokenOptionItem/TokenOptionItem'
import { useSwapOutputQuickSelectTokens } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/useSwapOutputQuickSelectTokens'
import { CurrencyField } from 'uniswap/src/types/currency'

const createKey = (currency: { isNative: boolean; chainId: number; address?: string }): string =>
  currency.isNative ? `${currency.chainId}-native` : `${currency.chainId}-${currency.address}`

export const TokenOptions = ({
  currencyField,
}: {
  currencyField: CurrencyField
}): JSX.Element | null => {
  const { allCurrencyInfos, numberOfOptions, isLoading } = useSwapOutputQuickSelectTokens(true)

  if (isLoading) {
    return null
  }

  return (
    <>
      {allCurrencyInfos.map((currencyInfo, index) => {
        const { currency } = currencyInfo
        const key = createKey(currency)

        return (
          <TokenOptionItem
            key={key}
            currencyField={currencyField}
            currencyInfo={currencyInfo}
            index={index}
            numOptions={numberOfOptions}
          />
        )
      })}
    </>
  )
}
