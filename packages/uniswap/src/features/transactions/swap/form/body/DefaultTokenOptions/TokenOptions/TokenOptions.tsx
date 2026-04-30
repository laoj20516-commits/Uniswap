import { useMemo } from 'react'
import { useCommonTokensOptionsWithFallback } from 'uniswap/src/components/TokenSelector/hooks/useCommonTokensOptionsWithFallback'
import { useAccountMeta } from 'uniswap/src/contexts/UniswapContext'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { TokenOptionItem } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/TokenOptionItem/TokenOptionItem'
import { MAX_NUMBER_OF_TOKENS } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/constants'
import { CurrencyField } from 'uniswap/src/types/currency'

const createKey = (currency: CurrencyInfo['currency']): string =>
  currency.isNative ? `${currency.chainId}-native` : `${currency.chainId}-${currency.address}`

const useCommonTokensOptionsInfo = (): {
  allCurrencyInfos: CurrencyInfo[]
  numberOfCommonTokenOptions: number
} => {
  const account = useAccountMeta()
  const {
    derivedSwapInfo: { chainId },
  } = useSwapFormContext()

  const { data: commonTokenOptions } = useCommonTokensOptionsWithFallback(account?.address, chainId)

  const allCurrencyInfos: CurrencyInfo[] = useMemo(() => {
    const list = commonTokenOptions?.slice(0, MAX_NUMBER_OF_TOKENS).map(({ currencyInfo }) => currencyInfo) ?? []
    const seen = new Set<string>()
    return list.filter((info) => {
      const key = createKey(info.currency)
      if (seen.has(key)) {return false}
      seen.add(key)
      return true
    })
  }, [commonTokenOptions])

  const numberOfCommonTokenOptions = allCurrencyInfos.length

  return {
    allCurrencyInfos,
    numberOfCommonTokenOptions,
  }
}

export const TokenOptions = ({ currencyField }: { currencyField: CurrencyField }): JSX.Element => {
  const { allCurrencyInfos, numberOfCommonTokenOptions } = useCommonTokensOptionsInfo()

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
            numOptions={numberOfCommonTokenOptions}
          />
        )
      })}
    </>
  )
}
