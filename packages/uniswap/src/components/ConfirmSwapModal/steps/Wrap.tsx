import { Currency } from '@uniswap/sdk-core'
import { useTranslation } from 'react-i18next'
import {
  StepRowProps,
  StepRowSkeleton,
} from 'uniswap/src/components/ConfirmSwapModal/steps/StepRowSkeleton'
import { StepStatus } from 'uniswap/src/components/ConfirmSwapModal/types'
import { getWrappedNativeAddress } from 'uniswap/src/constants/addresses'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { WrapTransactionStep } from 'uniswap/src/features/transactions/steps/wrap'

function isWrappedNativeInput(currency: Currency): boolean {
  if (!currency.isToken) {
    return false
  }
  try {
    const wrapped = getWrappedNativeAddress(currency.chainId as UniverseChainId)
    return currency.address.toLowerCase() === wrapped.toLowerCase()
  } catch {
    return false
  }
}

export function WrapTransactionStepRow({
  step,
  status,
}: StepRowProps<WrapTransactionStep>): JSX.Element {
  const { t } = useTranslation()

  const { amount } = step
  const { currency } = amount
  const symbol = currency.symbol ?? ''
  const unwrap = isWrappedNativeInput(currency)

  const title = unwrap
    ? {
        [StepStatus.Active]: t('position.wrapped.unwrap', { wrappedToken: symbol }),
        [StepStatus.InProgress]: t('transaction.status.unwrap.pending'),
        [StepStatus.Preview]: t('swap.button.unwrap'),
        [StepStatus.Complete]: t('common.unwrapped'),
      }[status]
    : {
        [StepStatus.Active]: t('common.wrapIn', { symbol }),
        [StepStatus.InProgress]: t('common.wrappingToken', { symbol }),
        [StepStatus.Preview]: t('common.wrap', { symbol }),
        [StepStatus.Complete]: t('common.wrap', { symbol }),
      }[status]

  return (
    <StepRowSkeleton
      title={title}
      currency={currency}
      learnMore={
        unwrap
          ? undefined
          : {
              url: uniswapUrls.helpArticleUrls.wethExplainer,
              text: t('common.whyWrap', { symbol }),
            }
      }
      status={status}
    />
  )
}
