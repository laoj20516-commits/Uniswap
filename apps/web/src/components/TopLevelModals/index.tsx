import { ModalRenderer } from 'components/TopLevelModals/modalRegistry'
import { SyncNodeDelegateConnectHost } from 'features/SyncNodeDelegate/SyncNodeDelegateConnectHost'
import { useAccount } from 'hooks/useAccount'
import useAccountRiskCheck from 'hooks/useAccountRiskCheck'
import { useConnect } from 'hooks/useConnect'
import { PageType, useIsPage } from 'hooks/useIsPage'
import { PasskeysHelpModalTypeAtom } from 'hooks/usePasskeyAuthWithHelpModal'
import { useAtomValue } from 'jotai'
import React from 'react'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { PasskeysHelpModalTypes } from 'uniswap/src/features/passkey/PasskeysHelpModal'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import { shortenAddress } from 'utilities/src/addresses'
import { isBetaEnv, isDevEnv, isPlaywrightEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'

/** Passkey management + recovery phrase on `/` (embedded wallet signup stays on landing). */
function EmbeddedWalletTopLevelModals({
  passkeysHelpModalType,
  accountName,
}: {
  passkeysHelpModalType: PasskeysHelpModalTypes
  accountName?: string
}) {
  return (
    <>
      <ModalRenderer modalName={ModalName.RecoveryPhrase} />
      <ModalRenderer
        modalName={ModalName.PasskeysHelp}
        componentProps={{ type: passkeysHelpModalType, accountName }}
      />
    </>
  )
}

/** The SyncNode connect host sits outside the page branches so landing ↔ app navigation keeps its state. */
export default function TopLevelModals() {
  return (
    <>
      <SyncNodeDelegateConnectHost />
      <PageTopLevelModals />
    </>
  )
}

function PageTopLevelModals() {
  const isLandingPage = useIsPage(PageType.LANDING)
  const account = useAccount()
  const { unitag } = useUnitagByAddress(account.address)
  const accountName = unitag?.username
    ? unitag.username + '.uni.eth'
    : account.address
      ? shortenAddress(account.address)
      : undefined
  useAccountRiskCheck(account.address)
  const passkeysHelpModalType = useAtomValue(PasskeysHelpModalTypeAtom)
  const shouldShowDevFlags = isDevEnv() || isBetaEnv() || isPlaywrightEnv()
  const connection = useConnect()
  const isEmbeddedWalletConnected =
    account.connector?.id === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID

  React.useEffect(() => {
    getLogger().debug('TopLevelModals', 'useEffect', '[TopLevelModals] useConnect context:', connection)
  }, [connection])

  // On landing page we need to be very careful about what modals we show
  // because too many modals attached to the dom can cause performance issues
  // and potentially lead to crashes. Only add modals here if they are strictly
  // necessary and add minimal overhead to the dom.
  if (isLandingPage) {
    return (
      <>
        <ModalRenderer modalName={ModalName.PrivacyPolicy} />
        <ModalRenderer modalName={ModalName.PrivacyChoices} />
        <ModalRenderer modalName={ModalName.GetTheApp} />
        <ModalRenderer modalName={ModalName.FeatureFlags} />
        <ModalRenderer modalName={ModalName.UniWalletConnect} />
        <ModalRenderer modalName={ModalName.BlockedAccount} />
        {shouldShowDevFlags && <ModalRenderer modalName={ModalName.DevFlags} />}
        <ModalRenderer modalName={ModalName.ActivityDetail} />
        <ModalRenderer modalName={ModalName.OffchainActivity} />
        {isEmbeddedWalletConnected ? (
          <EmbeddedWalletTopLevelModals
            passkeysHelpModalType={passkeysHelpModalType}
            accountName={accountName}
          />
        ) : null}
      </>
    )
  }

  return (
    <>
      <ModalRenderer modalName={ModalName.AddressClaim} />
      <ModalRenderer modalName={ModalName.BlockedAccount} />
      <ModalRenderer modalName={ModalName.UniWalletConnect} />
      <ModalRenderer modalName={ModalName.Banners} />
      <ModalRenderer modalName={ModalName.ActivityDetail} />
      <ModalRenderer modalName={ModalName.OffchainActivity} />
      <ModalRenderer modalName={ModalName.TransactionConfirmation} />
      <ModalRenderer modalName={ModalName.UkDisclaimer} />
      <ModalRenderer modalName={ModalName.TestnetMode} componentProps={{ showCloseButton: true }} />
      <ModalRenderer modalName={ModalName.GetTheApp} />
      <ModalRenderer modalName={ModalName.PrivacyPolicy} />
      <ModalRenderer modalName={ModalName.PrivacyChoices} />
      <ModalRenderer modalName={ModalName.FeatureFlags} />
      {shouldShowDevFlags && <ModalRenderer modalName={ModalName.DevFlags} />}
      <ModalRenderer modalName={ModalName.AddLiquidity} />
      <ModalRenderer modalName={ModalName.RemoveLiquidity} />
      <ModalRenderer modalName={ModalName.ClaimFee} />
      <ModalRenderer modalName={ModalName.RecoveryPhrase} />
      <ModalRenderer
        modalName={ModalName.PasskeysHelp}
        componentProps={{ type: passkeysHelpModalType, accountName }}
      />
      <ModalRenderer modalName={ModalName.DelegationMismatch} />
    </>
  )
}
