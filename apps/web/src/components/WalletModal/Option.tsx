// apps/web/src/components/WalletModal/Option.tsx
import Loader from 'components/Icons/LoadingSpinner'
import { DetectedBadge } from 'components/WalletModal/shared'
import { ConnectorID, useConnectorWithId } from 'components/WalletModal/useOrderedConnections'
import {
  CONNECTOR_ICON_OVERRIDE_MAP,
  useRecentConnectorId,
} from 'components/Web3Provider/constants'
import { useConnect } from 'hooks/useConnect'
import { useSignInWithPasskey, type UseSignInWithPasskeySlice } from 'hooks/useSignInWithPasskey'
import { useAtom } from 'jotai'
import { useMemo, useRef } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { persistHideMobileAppPromoBannerAtom } from 'state/application/atoms'
import { ThemedText } from 'theme/components'
import { Flex, Image, Text } from 'ui/src'
import { UNISWAP_LOGO } from 'ui/src/assets'
import { ChevronLeft } from 'ui/src/components/icons/ChevronLeft'
import { Passkey } from 'ui/src/components/icons/Passkey'
import { ScanQr } from 'ui/src/components/icons/ScanQr'
import { WalletFilled } from 'ui/src/components/icons/WalletFilled'
import { iconSizes } from 'ui/src/theme'
import Badge, { BadgeVariant } from 'uniswap/src/components/badge/Badge'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { getLogger } from 'utilities/src/logger/logger'
import { isMobileWeb } from 'utilities/src/platform'
import type { Connector } from 'wagmi'

export enum AlternativeOption {
  OTHER_WALLETS = 'OTHER_WALLETS',
}

const RecentBadge = () => (
  <Badge badgeVariant={BadgeVariant.SOFT} borderRadius={4} p={1} px={4}>
    <ThemedText.LabelMicro color="accent1">
      <Trans i18nKey="common.recent" />
    </ThemedText.LabelMicro>
  </Badge>
)

function EmbeddedWalletIcon() {
  return (
    <Flex p="$spacing6" backgroundColor="$accent2" borderRadius="$rounded8">
      <Passkey color="$accent1" size="$icon.20" />
    </Flex>
  )
}

function UniswapMobileIcon({ iconSize }: { iconSize: number }) {
  return isMobileWeb ? (
    <Image height={iconSize} source={UNISWAP_LOGO} width={iconSize} />
  ) : (
    <ScanQr
      size={iconSize}
      minWidth={iconSize}
      color="$accent1"
      backgroundColor="$accent2"
      borderRadius={8}
      p={7}
    />
  )
}

function OtherWalletsIcon() {
  return (
    <Flex p="$spacing6" backgroundColor="$accent2" borderRadius="$rounded8">
      <WalletFilled size={20} color="$accent1" />
    </Flex>
  )
}

function getIcon({
  connector,
  connectorId,
  isEmbeddedWalletEnabled,
}: {
  connector?: Connector
  connectorId: string
  isEmbeddedWalletEnabled: boolean
}) {
  const iconSize = isEmbeddedWalletEnabled ? iconSizes.icon32 : iconSizes.icon40

  if (connectorId === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID) {
    return <EmbeddedWalletIcon />
  } else if (connectorId === CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID) {
    return <UniswapMobileIcon iconSize={iconSize} />
  } else if (connectorId === AlternativeOption.OTHER_WALLETS) {
    return <OtherWalletsIcon />
  } else {
    const icon = CONNECTOR_ICON_OVERRIDE_MAP[connectorId] ?? connector?.icon
    return (
      <Image
        src={icon}
        width={40}
        height={40}
        borderRadius="$rounded8"
        borderWidth={1}
        borderColor="$surface3"
        objectFit="contain"
        aria-label={connector?.name}
        data-testid="wallet-connector-icon"
      />
    )
  }
}

function getConnectorText({
  connector,
  connectorId,
  t,
}: {
  connector?: Connector
  connectorId: string
  t: ReturnType<typeof useTranslation>['t']
}) {
  if (connectorId === CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID) {
    return t('common.uniswapMobile')
  } else if (connectorId === AlternativeOption.OTHER_WALLETS) {
    return t('wallet.other')
  } else if (connectorId === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID) {
    return t('account.passkey.log.in.title')
  } else {
    return connector?.name
  }
}

function RightSideDetail({
  isPendingConnection,
  isRecent,
  detected,
  isOtherWallets,
}: {
  isPendingConnection: boolean
  isRecent: boolean
  detected?: boolean
  isOtherWallets?: boolean
}) {
  if (isPendingConnection) {
    return <Loader />
  }
  if (isRecent) {
    return <RecentBadge />
  }
  if (detected) {
    return <DetectedBadge />
  }
  if (isOtherWallets) {
    return <ChevronLeft size="$icon.24" color="$neutral3" />
  }
  return null
}

function OptionWithSignInHook({
  connectorId,
  detected,
  onPress,
}: {
  connectorId: string
  detected?: boolean
  onPress?: () => void
}) {
  const passkey = useSignInWithPasskey()
  return (
    <OptionContent
      connectorId={connectorId}
      detected={detected}
      onPress={onPress}
      passkey={{ mutateAsync: passkey.mutateAsync, isPending: passkey.isPending }}
    />
  )
}

function OptionContent({
  connectorId,
  detected,
  onPress,
  passkey,
}: {
  connectorId: string
  detected?: boolean
  onPress?: () => void
  passkey: UseSignInWithPasskeySlice
}) {
  const { t } = useTranslation()
  const connection = useConnect()
  const connector = useConnectorWithId(connectorId as ConnectorID)
  const isEmbeddedWalletEnabled = useFeatureFlag(FeatureFlags.EmbeddedWallet)
  const { mutateAsync: signInWithPasskeyAsync, isPending: isSignInWithPasskeyPending } = passkey
  const passkeySignInInFlightRef = useRef(false)
  const [, setPersistHideMobileAppPromoBanner] = useAtom(persistHideMobileAppPromoBannerAtom)

  const isPendingConnection =
    connector !== undefined && connection.isConnecting && connection.variables?.connector === connector
  const isEmbeddedPasskeyPending =
    connectorId === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID &&
    isSignInWithPasskeyPending
  const isRecent = connectorId === useRecentConnectorId()
  const icon = getIcon({ connector, connectorId, isEmbeddedWalletEnabled })
  const text = getConnectorText({ connector, connectorId, t })

  const handleConnectionFn = useMemo(
    () =>
      async function handleWalletConnection() {
        try {
          if (onPress) {
            onPress()
          }

          switch (connectorId) {
            case CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID:
              if (isSignInWithPasskeyPending || passkeySignInInFlightRef.current) {
                return
              }
              passkeySignInInFlightRef.current = true
              try {
                await signInWithPasskeyAsync()
              } finally {
                passkeySignInInFlightRef.current = false
              }
              break
            case CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID:
              setPersistHideMobileAppPromoBanner(true)
              if (!connector) {
                return
              }
              await connection.connectWallet(connector)
              break
            default:
              if (!connector) {
                return
              }
              await connection.connectWallet(connector)
              break
          }
        } catch (e) {
          getLogger().debug(
            'Option',
            'handleWalletConnection',
            '[Option.tsx] handleWalletConnection error',
            e,
          )
        }
      },
    [
      connector,
      connectorId,
      connection,
      onPress,
      setPersistHideMobileAppPromoBanner,
      isSignInWithPasskeyPending,
      signInWithPasskeyAsync,
    ],
  )

  return (
    <Trace logPress>
      <Flex
        alignItems="center"
        backgroundColor="$surface2"
        borderRadius="$rounded16"
        flexDirection="row"
        gap="$spacing12"
        justifyContent="space-between"
        p="$spacing12"
        position="relative"
        testID={`wallet-option-${connectorId}`}
        onPress={handleConnectionFn}
      >
        <Flex alignItems="center" flexDirection="row" gap="$spacing12">
          {icon}
          <Flex>
            <Text color="$neutral1" variant="body1">
              {text}
            </Text>
          </Flex>
        </Flex>
        <RightSideDetail
          detected={detected}
          isOtherWallets={connectorId === AlternativeOption.OTHER_WALLETS}
          isPendingConnection={isPendingConnection || isEmbeddedPasskeyPending}
          isRecent={isRecent}
        />
      </Flex>
    </Trace>
  )
}

/** Wallet row; pass `passkeyOverride` from `createUseSignInWithPasskeyTestStub` in Storybook to avoid WebAuthn. */
export function Option({
  connectorId,
  detected,
  onPress,
  passkeyOverride,
}: {
  connectorId: string
  detected?: boolean
  onPress?: () => void
  passkeyOverride?: UseSignInWithPasskeySlice
}) {
  if (passkeyOverride) {
    return (
      <OptionContent
        connectorId={connectorId}
        detected={detected}
        onPress={onPress}
        passkey={passkeyOverride}
      />
    )
  }
  return (
    <OptionWithSignInHook connectorId={connectorId} detected={detected} onPress={onPress} />
  )
}
