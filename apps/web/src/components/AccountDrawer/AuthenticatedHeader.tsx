// ------------------------------------------------------------------
//  AuthenticatedHeader.tsx  ✅ a11y & TS/sonarlint 修复
// -----------------------------------------------------------------

import { NetworkStatus } from '@apollo/client'
import { InterfaceElementName } from 'uniswap/src/features/telemetry/events'
import { CurrencyAmount, Token } from '@uniswap/sdk-core'
import { AddressDisplay } from 'components/AccountDetails/AddressDisplay'
import { ActionTile } from 'components/AccountDrawer/ActionTile'
import IconButton, { IconWithConfirmTextButton } from 'components/AccountDrawer/IconButton'
import { EmptyWallet } from 'components/AccountDrawer/MiniPortfolio/EmptyWallet'
import { ExtensionDeeplinks } from 'components/AccountDrawer/MiniPortfolio/ExtensionDeeplinks'
import MiniPortfolio from 'components/AccountDrawer/MiniPortfolio/MiniPortfolio'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { ModalState, miniPortfolioModalStateAtom } from 'components/AccountDrawer/constants'
import { LimitedSupportBanner } from 'components/Banner/LimitedSupportBanner'
import { Power } from 'components/Icons/Power'
import { Settings } from 'components/Icons/Settings'
import StatusIcon from 'components/Identicon/StatusIcon'
import { ReceiveCryptoModal } from 'components/ReceiveCryptoModal'
import DelegationMismatchModal from 'components/delegation/DelegationMismatchModal'
import { useTokenBalancesQuery } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { useAccount } from 'hooks/useAccount'
import { useDisconnect } from 'hooks/useDisconnect'
import { useIsUniExtensionConnected } from 'hooks/useIsUniExtensionConnected'
import { useModalState } from 'hooks/useModalState'
import { useSignOutWithPasskey } from 'hooks/useSignOutWithPasskey'
import { useAtom } from 'jotai'
import { useCallback, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { useUserHasAvailableClaim, useUserUnclaimedAmount } from 'state/claim/hooks'
import { CopyHelper } from 'theme/components/CopyHelper'
import type { Address } from 'viem'
import { Button, Flex, Text } from 'ui/src'
import { ArrowDownCircleFilled } from 'ui/src/components/icons/ArrowDownCircleFilled'
import { Bank } from 'ui/src/components/icons/Bank'
import { Shine } from 'ui/src/loading/Shine'
import AnimatedNumber, {
  BALANCE_CHANGE_INDICATION_DURATION,
} from 'uniswap/src/components/AnimatedNumber/AnimatedNumber'
import { RelativeChange } from 'uniswap/src/components/RelativeChange/RelativeChange'
import { TestnetModeBanner } from 'uniswap/src/components/banners/TestnetModeBanner'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { useENSName } from 'uniswap/src/features/ens/api'
import { FiatCurrency } from 'uniswap/src/features/fiatCurrency/constants'
import { useAppFiatCurrency, useAppFiatCurrencyInfo } from 'uniswap/src/features/fiatCurrency/hooks'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useLocalizationContext } from 'uniswap/src/features/language/LocalizationContext'
import { setIsTestnetModeEnabled } from 'uniswap/src/features/settings/slice'
import { useHasAccountMismatchOnAnyChain } from 'uniswap/src/features/smartWallet/mismatch/hooks'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import i18next from 'uniswap/src/i18n'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { shortenAddress } from 'utilities/src/addresses'
import { NumberType } from 'utils/formatNumbers'
import { useEvent } from 'utilities/src/react/hooks'
import { isPathBlocked } from 'utils/blockedPaths'

// ------------------------------------------------------------------
// Props (readonly)  S6759 fix
// -----------------------------------------------------------------
interface AuthenticatedHeaderProps {
  readonly account: Address
  readonly openSettings: () => void
}

// ------------------------------------------------------------------
// Component
// -----------------------------------------------------------------
export default function AuthenticatedHeader({ account, openSettings }: AuthenticatedHeaderProps) {
  const { disconnect } = useDisconnect()
  const { data: ENSName } = useENSName(account)
  const { t } = useTranslation()
  const navigate = useNavigate()

  const [modalState, setModalState] = useAtom(miniPortfolioModalStateAtom)

  const shouldShowBuyFiatButton = !isPathBlocked('/buy')
  const isUniExtensionConnected = useIsUniExtensionConnected()
  const { isTestnetModeEnabled } = useEnabledChains()
  const connectedAccount = useAccount()
  const connectedWithEmbeddedWallet =
    connectedAccount.connector?.id === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID
  const { signOutWithPasskey } = useSignOutWithPasskey()
  const isRightToLeft = i18next.dir() === 'rtl'

  const unclaimedAmount: CurrencyAmount<Token> | undefined = useUserUnclaimedAmount(account)
  const isUnclaimed = useUserHasAvailableClaim(account)
  const { toggleModal: toggleClaimModal } = useModalState(ModalName.AddressClaim)

  const accountDrawer = useAccountDrawer()
  const dispatch = useDispatch()

  // ----------------------------------------------------------------
  // Disconnect handler – remove await  (S4123)
  // ----------------------------------------------------------------
  const handleDisconnect = useCallback(() => {
    if (connectedWithEmbeddedWallet) {
      // even if signOutWithPasskey returns Promise,忽略返回值即可
      void signOutWithPasskey()
    }
    dispatch(setIsTestnetModeEnabled(false))
    disconnect()
    accountDrawer.close()
  }, [connectedWithEmbeddedWallet, dispatch, disconnect, accountDrawer, signOutWithPasskey])

  const handleBuyCryptoClick = useCallback(() => {
    accountDrawer.close()
    navigate(`/buy`, { replace: true })
  }, [accountDrawer, navigate])

  const openAddressQRModal = useEvent(() => setModalState(ModalState.QR_CODE))
  const openCEXTransferModal = useEvent(() => setModalState(ModalState.CEX_TRANSFER))
  const openReceiveCryptoModal = useEvent(() => setModalState(ModalState.DEFAULT))

  // Share AdaptiveTokenBalancesProvider with Web3Status hover prefetch (Cypress: fetch on hover, not on connect;
  // open drawer must not issue a second PortfolioBalances when cache is warm).
  const tokenBalancesQuery = useTokenBalancesQuery({ cacheOnly: !accountDrawer.isOpen })
  const data = useMemo(() => {
    const portfolio = tokenBalancesQuery.data?.portfolios?.[0]
    if (!portfolio) {
      return undefined
    }
    return {
      balanceUSD: portfolio.tokensTotalDenominatedValue?.value,
      percentChange: portfolio.tokensTotalDenominatedValueChange?.percentage?.value,
      absoluteChangeUSD: portfolio.tokensTotalDenominatedValueChange?.absolute?.value,
    }
  }, [tokenBalancesQuery.data])
  const { percentChange, absoluteChangeUSD, balanceUSD } = data || {}
  const loading = Boolean(tokenBalancesQuery.loading)
  const networkStatus = tokenBalancesQuery.networkStatus ?? NetworkStatus.ready

  const isLoading = loading && !data
  const isWarmLoading = !!data && networkStatus === NetworkStatus.loading

  const currency = useAppFiatCurrency()
  const currencyComponents = useAppFiatCurrencyInfo()
  const { convertFiatAmountFormatted } = useLocalizationContext()
  const totalFormattedValue = convertFiatAmountFormatted(balanceUSD, NumberType.PortfolioBalance)

  // denominated portfolio balance on testnet is always 0.
  // Empty-wallet CTAs only after Adaptive PortfolioBalances has settled with USD === 0
  // (upstream useIsPortfolioZero). Never-fetched (`data` unset) or in-flight `isLoading`
  // must not look empty — otherwise opening the drawer flashes EmptyWallet before
  // subscribe/fetch. Do not treat `undefined` as zero (missing total ≠ empty wallet).
  const isPortfolioZero =
    !isTestnetModeEnabled &&
    !isLoading &&
    tokenBalancesQuery.data != null &&
    balanceUSD === 0
  // Mount portfolio body only while open so closed-drawer hover can warm Adaptive cache without
  // TokensTab/MiniPortfolio in the tree (TokensTab is cacheOnly; this header owns subscribe).
  const showPortfolioBody = accountDrawer.isOpen
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false)

  const isDelegationMismatch = useHasAccountMismatchOnAnyChain()
  const isPermitMismatchUxEnabled = useFeatureFlag(FeatureFlags.EnablePermitMismatchUX)
  const shouldShowDelegationMismatch = isPermitMismatchUxEnabled && isDelegationMismatch
  const [displayDelegationMismatchModal, setDisplayDelegationMismatchModal] = useState(false)

  const { unitag } = useUnitagByAddress(account)
  const showAddress = ENSName || unitag?.username

  // ---------------------------------------------------------------
  // TS2869 / S6638 fix – safe fallback without ??
  // --------------------------------------------------------------
  const amount = unclaimedAmount ? unclaimedAmount.toFixed(0, { groupSeparator: ',' }) : '-'

  const shouldFadePortfolioDecimals =
    (currency === FiatCurrency.UnitedStatesDollar || currency === FiatCurrency.Euro) &&
    currencyComponents.symbolAtFront

  // ------------------------------------------------------------------
  // JSX
  // -----------------------------------------------------------------
  return (
    <>
      {/* minHeight={0}: allow flex child to shrink so TokensTab AutoSizer gets a bounded viewport */}
      <Flex
        flex={1}
        minHeight={0}
        px="$padding16"
        py={isUniExtensionConnected ? '$spacing16' : '$spacing20'}
      >
        <TestnetModeBanner mt={isUniExtensionConnected ? -16 : -20} mx={-24} mb="$spacing16" />

        {/* header buttons */}
        <Flex row justifyContent="space-between" alignItems="flex-start" mb="$spacing8" flexShrink={0}>
          <StatusIcon size={48} />
          <Flex row gap="$spacing8">
            <IconButton
              hideHorizontal={showDisconnectConfirm}
              data-testid={TestID.WalletSettings}
              onClick={openSettings}
              Icon={Settings}
            />
            <Trace
              logPress
              element={InterfaceElementName.DISCONNECT_WALLET_BUTTON}
              properties={{ connector_id: connectedAccount.connector?.id }}
            >
              <IconWithConfirmTextButton
                data-testid={TestID.WalletDisconnect}
                onConfirm={handleDisconnect}
                onShowConfirm={setShowDisconnectConfirm}
                Icon={Power}
                text={t('common.button.disconnect')}
                dismissOnHoverOut
              />
            </Trace>
          </Flex>
        </Flex>

        {/* address + ENS/unitag */}
        <Flex gap="$spacing4" data-testid={TestID.AccountDrawerStatus} flexShrink={0}>
          <Text variant="subheading1" color="$neutral1">
            <AddressDisplay enableCopyAddress={!showAddress} address={account} />
          </Text>
          {showAddress && (
            <CopyHelper iconSize={14} iconPosition="right" toCopy={account}>
              <Text variant="body3" color="neutral3">
                {shortenAddress(account)}
              </Text>
            </CopyHelper>
          )}
        </Flex>

        {/* portfolio section — flex column so MiniPortfolio fills remaining drawer height */}
        <Flex flex={1} minHeight={0} mt="$spacing16">
          <Flex gap="$spacing4" mb="$spacing16" data-testid="portfolio-total-balance" flexShrink={0}>
            <AnimatedNumber
              balance={balanceUSD}
              isRightToLeft={isRightToLeft}
              colorIndicationDuration={BALANCE_CHANGE_INDICATION_DURATION}
              loading={isLoading}
              loadingPlaceholderText="000000.00"
              shouldFadeDecimals={shouldFadePortfolioDecimals}
              value={totalFormattedValue}
              warmLoading={isWarmLoading}
            />
            {!isPortfolioZero && (
              <Shine disabled={!isWarmLoading}>
                <RelativeChange
                  absoluteChange={absoluteChangeUSD}
                  arrowSize="$icon.16"
                  change={percentChange}
                  loading={isLoading}
                  negativeChangeColor={isWarmLoading ? '$neutral2' : '$statusCritical'}
                  positiveChangeColor={isWarmLoading ? '$neutral2' : '$statusSuccess'}
                  variant="body3"
                />
              </Shine>
            )}
          </Flex>

          {shouldShowDelegationMismatch && (
            <LimitedSupportBanner onPress={() => setDisplayDelegationMismatchModal(true)} />
          )}

          {isUniExtensionConnected ? (
            <ExtensionDeeplinks account={account} />
          ) : (
            <>
              {!showPortfolioBody ? null : isPortfolioZero ? (
                <EmptyWallet
                  handleBuyCryptoClick={handleBuyCryptoClick}
                  handleReceiveCryptoClick={openAddressQRModal}
                  handleCEXTransferClick={openCEXTransferModal}
                  shouldShowBuyFiatButton={shouldShowBuyFiatButton}
                />
              ) : (
                <Flex flex={1} minHeight={0} gap="$gap8">
                  <Flex row gap="$gap8" flexShrink={0}>
                    {shouldShowBuyFiatButton && (
                      <ActionTile
                        dataTestId={TestID.WalletBuyCrypto}
                        Icon={<Bank size={24} color="$accent1" />}
                        name={t('common.buy.label')}
                        onClick={handleBuyCryptoClick}
                      />
                    )}
                    <ActionTile
                      dataTestId={TestID.WalletReceiveCrypto}
                      Icon={<ArrowDownCircleFilled size={24} color="$accent1" />}
                      name={t('common.receive')}
                      onClick={openReceiveCryptoModal}
                    />
                  </Flex>
                  <Flex flex={1} minHeight={0}>
                    <MiniPortfolio account={account} />
                  </Flex>
                </Flex>
              )}

              {isUnclaimed && (
                <Button
                  my="$spacing8"
                  fill={false}
                  onPress={toggleClaimModal}
                  style={{ background: 'linear-gradient(to right, #9139b0 0%, #4261d6 100%)' }}
                >
                  <Trans i18nKey="account.authHeader.claimReward" values={{ amount }} />
                </Button>
              )}
            </>
          )}
        </Flex>
      </Flex>

      {/* modals */}
      {modalState !== undefined && <ReceiveCryptoModal />}
      {displayDelegationMismatchModal && (
        <DelegationMismatchModal onClose={() => setDisplayDelegationMismatchModal(false)} />
      )}
    </>
  )
}
