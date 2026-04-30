import { useMemo } from 'react'
import {
  FiatOnRampTransactionStatus,
  FiatOnRampTransactionType,
} from 'state/fiatOnRampTransactions/types'
import { ExternalLink } from 'ui/src/components/icons/ExternalLink'
import { UNISWAP_WEB_URL } from 'uniswap/src/constants/urls'
import { FORQuoteItem } from 'uniswap/src/features/fiatOnRamp/FORQuoteItem'
import { FORServiceProvider } from 'uniswap/src/features/fiatOnRamp/types'
import { v4 as uuid } from 'uuid'

import { useAddFiatOnRampTransaction } from 'state/fiatOnRampTransactions/hooks'
import { useLazyFiatOnRampAggregatorTransferWidgetQuery } from 'uniswap/src/features/fiatOnRamp/api'

interface ProviderOptionProps {
  serviceProvider: FORServiceProvider
  walletAddress: string
  setConnectedProvider: (provider: FORServiceProvider) => void
  setErrorProvider: (provider: FORServiceProvider) => void
}

export function ProviderOption({
  walletAddress,
  serviceProvider,
  setConnectedProvider,
  setErrorProvider,
}: ProviderOptionProps) {
  const addFiatOnRampTransaction = useAddFiatOnRampTransaction()
  const externalTransactionId = useMemo(() => uuid(), [])

  const widgetQueryParams = useMemo(() => {
    return {
      serviceProvider: serviceProvider.serviceProvider,
      walletAddress,
      externalSessionId: externalTransactionId,
      redirectUrl: `${UNISWAP_WEB_URL}/buy`,
    }
  }, [walletAddress, serviceProvider.serviceProvider, externalTransactionId])

  const providerWidgetUrl = serviceProvider.widgetUrl?.trim() || undefined

  const [triggerTransferWidget, { isLoading: widgetLoading, isFetching: widgetFetching }] =
    useLazyFiatOnRampAggregatorTransferWidgetQuery()

  const isRowLoading = !providerWidgetUrl && (widgetLoading || widgetFetching)

  const openWidgetAndTrack = (widgetUrl: string) => {
    window.open(widgetUrl, '_blank')
    setConnectedProvider(serviceProvider)
    addFiatOnRampTransaction({
      externalSessionId: externalTransactionId,
      account: walletAddress,
      status: FiatOnRampTransactionStatus.INITIATED,
      forceFetched: false,
      addedAt: Date.now(),
      type: FiatOnRampTransactionType.TRANSFER,
      syncedWithBackend: false,
      provider: serviceProvider.serviceProvider,
    })
  }

  return (
    <FORQuoteItem
      key={serviceProvider.name}
      serviceProvider={serviceProvider}
      hoverIcon={
        <ExternalLink position="absolute" right="$spacing12" size={20} color="$neutral2" />
      }
      isLoading={isRowLoading}
      onPress={async () => {
        if (providerWidgetUrl) {
          openWidgetAndTrack(providerWidgetUrl)
          return
        }
        try {
          const widgetPayload = await triggerTransferWidget(widgetQueryParams).unwrap()
          openWidgetAndTrack(widgetPayload.widgetUrl)
        } catch {
          setErrorProvider(serviceProvider)
        }
      }}
    />
  )
}
