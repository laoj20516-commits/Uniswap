import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { useBuyFormContext } from 'pages/Swap/Buy/BuyFormContext'
import { useTranslation } from 'react-i18next'
import { Button, useIsShortMobileDevice, type ButtonProps } from 'ui/src'
import { useAccount } from 'wagmi'

interface BuyFormButtonProps {
  forceDisabled?: boolean
}

export function BuyFormButton({ forceDisabled }: BuyFormButtonProps) {
  const account = useAccount()
  const accountDrawer = useAccountDrawer()
  const { t } = useTranslation()
  const isShortMobileDevice = useIsShortMobileDevice()

  const { buyFormState, derivedBuyFormInfo, setBuyFormState } = useBuyFormContext()
  const { inputAmount, quoteCurrency } = buyFormState
  const { notAvailableInThisRegion, quotesValidForCta, fetchingQuotes, error } = derivedBuyFormInfo

  const buttonSize: ButtonProps['size'] = isShortMobileDevice ? 'small' : 'large'

  if (!account.isConnected) {
    return (
      <Button
        size={buttonSize}
        variant="branded"
        emphasis="secondary"
        fill
        onPress={accountDrawer.open}
      >
        {t('common.connectWallet.button')}
      </Button>
    )
  }

  if (!inputAmount || forceDisabled || notAvailableInThisRegion || !quoteCurrency) {
    return (
      <Button size={buttonSize} key="BuyFormButton" isDisabled>
        {notAvailableInThisRegion
          ? t('common.notAvailableInRegion.error')
          : quoteCurrency
          ? t('common.noAmount.error')
          : t('common.selectToken.label')}
      </Button>
    )
  }

  // Continue requires quotes that apply to the current country/fiat — not a stale prior selection.
  return (
    <Button
      size={buttonSize}
      variant="branded"
      loading={fetchingQuotes}
      key="BuyFormButton"
      isDisabled={Boolean(error || !quotesValidForCta || (fetchingQuotes && !quotesValidForCta))}
      onPress={() => {
        setBuyFormState((prev) => ({ ...prev, providerModalOpen: true }))
      }}
    >
      {t('common.button.continue')}
    </Button>
  )
}
