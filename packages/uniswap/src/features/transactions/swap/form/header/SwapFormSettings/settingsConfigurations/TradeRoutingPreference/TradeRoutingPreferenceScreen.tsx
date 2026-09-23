import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Flex } from 'ui/src'
import { useUniswapContextSelector } from 'uniswap/src/contexts/UniswapContext'
import { ProtocolItems } from 'uniswap/src/data/tradingApi/__generated__'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { ElementName } from 'uniswap/src/features/telemetry/events'
import { useTransactionSettingsContext } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { isDefaultTradeRouteOptions } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/TradeRoutingPreference/isDefaultOptions'
import {
  createGetProtocolTitle,
  DefaultOptionDescription,
  DefaultOptionFooterContent,
  DefaultOptionTitle,
  OptionRow,
} from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/TradeRoutingPreference/TradeRoutingPreferenceScreenOptions'
import { useV4SwapEnabled } from 'uniswap/src/features/transactions/swap/hooks/useV4SwapEnabled'
import { V4HooksInfo } from 'uniswap/src/features/transactions/swap/modals/V4HooksInfo'
import {
  DEFAULT_PROTOCOL_OPTIONS,
  FrontendSupportedProtocol,
} from 'uniswap/src/features/transactions/swap/utils/protocols'

export function TradeRoutingPreferenceScreen(): JSX.Element {
  const { t } = useTranslation()
  const getIsUniswapXSupported = useUniswapContextSelector((state) => state.getIsUniswapXSupported)
  const { selectedProtocols, isV4HookPoolsEnabled, updateTransactionSettings } =
    useTransactionSettingsContext()
  const isV4HooksToggleFFEnabled = useFeatureFlag(FeatureFlags.SwapSettingsV4HooksToggle)
  const [isDefault, setIsDefault] = useState(
    isDefaultTradeRouteOptions(selectedProtocols, isV4HookPoolsEnabled, isV4HooksToggleFFEnabled),
  )
  const uniswapXEnabledFlag = useFeatureFlag(FeatureFlags.UniswapX)

  const { chainId } = useSwapFormContext().derivedSwapInfo
  const isUniswapXSupported = getIsUniswapXSupported?.(chainId)
  const uniswapXEnabled = uniswapXEnabledFlag && chainId !== UniverseChainId.Monad
  const v4SwapEnabled = useV4SwapEnabled(chainId)
  const chainName = getChainInfo(chainId).name
  const restrictionDescription = t('swap.settings.protection.subtitle.unavailable', { chainName })

  // We prevent the user from deselecting all options
  const onlyOneProtocolSelected = selectedProtocols.length === 1 && !isV4HookPoolsEnabled

  const classicProtocolsCount = selectedProtocols.filter((p) => {
    if (!v4SwapEnabled && p === ProtocolItems.V4) {
      return false
    }

    return p !== ProtocolItems.UNISWAPX_V2
  }).length

  // Prevent the user from deselecting all on-chain protocols (AKA only selecting UniswapX)
  const onlyOneClassicProtocolSelected =
    (classicProtocolsCount === 1 && !isV4HookPoolsEnabled) ||
    (classicProtocolsCount === 0 && isV4HookPoolsEnabled)

  const toggleProtocol = useCallback(
    (protocol: FrontendSupportedProtocol) => {
      if (selectedProtocols.includes(protocol)) {
        updateTransactionSettings({
          selectedProtocols: selectedProtocols.filter((p) => p !== protocol),
        })
      } else {
        updateTransactionSettings({ selectedProtocols: [...selectedProtocols, protocol] })
      }
    },
    [updateTransactionSettings, selectedProtocols],
  )

  const toggleV4Hooks = useCallback(() => {
    updateTransactionSettings({ isV4HookPoolsEnabled: !isV4HookPoolsEnabled })
  }, [updateTransactionSettings, isV4HookPoolsEnabled])

  const toggleDefault = useCallback(() => {
    setIsDefault(!isDefault)
    if (!isDefault) {
      updateTransactionSettings({
        selectedProtocols: DEFAULT_PROTOCOL_OPTIONS,
        isV4HookPoolsEnabled: true,
      })
    }
  }, [updateTransactionSettings, isDefault])

  const getProtocolTitle = createGetProtocolTitle({
    isUniswapXSupported,
    t,
  })

  return (
    <Flex gap="$spacing16" my="$spacing16">
      <OptionRow
        alignItems="flex-start"
        active={isDefault}
        description={<DefaultOptionDescription v4SwapEnabled={v4SwapEnabled} />}
        elementName={ElementName.SwapRoutingPreferenceDefault}
        title={<DefaultOptionTitle v4SwapEnabled={v4SwapEnabled} />}
        cantDisable={false}
        footerContent={
          <DefaultOptionFooterContent
            isUniswapXSupported={isUniswapXSupported}
            isUniswapXEnabled={uniswapXEnabled}
            isDefault={isDefault}
          />
        }
        onSelect={toggleDefault}
      />
      {!isDefault && (
        <>
          {uniswapXEnabledFlag && (
            <OptionRow
              active={
                isUniswapXSupported === false
                  ? false
                  : uniswapXEnabled && selectedProtocols.includes(ProtocolItems.UNISWAPX_V2)
              }
              elementName={ElementName.SwapRoutingPreferenceUniswapX}
              title={getProtocolTitle(ProtocolItems.UNISWAPX_V2)}
              cantDisable={onlyOneProtocolSelected}
              disabled={isUniswapXSupported === false || !uniswapXEnabled}
              description={!uniswapXEnabled ? restrictionDescription : undefined}
              onSelect={() => toggleProtocol(ProtocolItems.UNISWAPX_V2)}
            />
          )}
          <OptionRow
            active={v4SwapEnabled && selectedProtocols.includes(ProtocolItems.V4)}
            elementName={ElementName.SwapRoutingPreferenceV4}
            title={getProtocolTitle(ProtocolItems.V4)}
            cantDisable={onlyOneClassicProtocolSelected}
            disabled={!v4SwapEnabled}
            description={!v4SwapEnabled ? restrictionDescription : undefined}
            onSelect={() => toggleProtocol(ProtocolItems.V4)}
          />
          {isV4HooksToggleFFEnabled && (
            <OptionRow
              active={isV4HookPoolsEnabled}
              elementName={ElementName.SwapRoutingPreferenceV4Hooks}
              title={<V4HooksInfo />}
              cantDisable={onlyOneClassicProtocolSelected}
              disabled={!v4SwapEnabled}
              onSelect={toggleV4Hooks}
            />
          )}
          <OptionRow
            active={selectedProtocols.includes(ProtocolItems.V3)}
            elementName={ElementName.SwapRoutingPreferenceV3}
            title={getProtocolTitle(ProtocolItems.V3)}
            cantDisable={onlyOneClassicProtocolSelected}
            onSelect={() => toggleProtocol(ProtocolItems.V3)}
          />
          <OptionRow
            active={selectedProtocols.includes(ProtocolItems.V2)}
            elementName={ElementName.SwapRoutingPreferenceV3}
            title={getProtocolTitle(ProtocolItems.V2)}
            cantDisable={onlyOneClassicProtocolSelected}
            onSelect={() => toggleProtocol(ProtocolItems.V2)}
          />
        </>
      )}
    </Flex>
  )
}
