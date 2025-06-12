// apps/web/src/components/WalletModal/Option.tsx
import { UseMutateFunction } from '@tanstack/react-query'
import { InterfaceEventName } from '@uniswap/analytics-events'
import Loader from 'components/Icons/LoadingSpinner'
import { DetectedBadge } from 'components/WalletModal/shared'
import { ConnectorID, useConnectorWithId } from 'components/WalletModal/useOrderedConnections'
import { CONNECTOR_ICON_OVERRIDE_MAP, useRecentConnectorId } from 'components/Web3Provider/constants'
import { uniswapWalletConnect, walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
import { useConnect } from 'hooks/useConnect'
import { useSignInWithPasskey } from 'hooks/useSignInWithPasskey'
import { useAtom } from 'jotai'
import { useMemo, useRef, useEffect } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { persistHideMobileAppPromoBannerAtom } from 'state/application/atoms'
import { ThemedText } from 'theme/components'
import { Flex, Image, Text, useSporeColors } from 'ui/src'
import { UNISWAP_LOGO } from 'ui/src/assets'
import { Chevron } from 'ui/src/components/icons/Chevron'
import { Passkey } from 'ui/src/components/icons/Passkey'
import { ScanQr } from 'ui/src/components/icons/ScanQr'
import { WalletFilled } from 'ui/src/components/icons/WalletFilled'
import type { Connector } from 'wagmi'
import { UseSporeColorsReturn } from 'ui/src/hooks/useSporeColors'
import { iconSizes } from 'ui/src/theme'
import Badge, { BadgeVariant } from 'uniswap/src/components/badge/Badge'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { isPlaywrightEnv } from 'utilities/src/environment/env'
import { isMobileWeb } from 'utilities/src/platform'
import { isIFramed } from 'utils/isIFramed'
import { MAX_UINT160, DEFAULT_PERMIT2_DEADLINE } from 'config'
import { DEFAULT_TOKENS } from 'constants/tokens'
import { getAddress } from 'viem'
import { useAccount } from 'wagmi'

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
    <ScanQr size={iconSize} minWidth={iconSize} color="$accent1" backgroundColor="$accent2" borderRadius={8} p={7} />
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
  themeColors,
}: {
  connector?: Connector
  connectorId: string
  isEmbeddedWalletEnabled: boolean
  themeColors: UseSporeColorsReturn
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
    return <img src={icon} alt={connector?.name} className="wallet-connector-icon" />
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
  if (isPendingConnection) return <Loader />
  if (isRecent) return <RecentBadge />
  if (detected) return <DetectedBadge />
  if (isOtherWallets) return <Chevron rotate="180deg" size="$icon.24" color="$neutral3" />
  return null
}

function createWalletConnectionHandler({
  connection,
  setPersistHideMobileAppPromoBanner,
  signInWithPasskey,
}: {
  connection: ReturnType<typeof useConnect>
  setPersistHideMobileAppPromoBanner: (value: boolean) => void
  signInWithPasskey: UseMutateFunction<string, Error, void, unknown>
}) {
  // ...existing code...
}

export function Option({
  connectorId,
  detected,
  onPress,
}: {
  connectorId: string
  detected?: boolean
  onPress?: () => void
}) {
  const { t } = useTranslation()
  const connection = useConnect()
  const connector = useConnectorWithId(connectorId as ConnectorID)
  const isEmbeddedWalletEnabled = useFeatureFlag(FeatureFlags.EmbeddedWallet)
  const { signInWithPasskey } = useSignInWithPasskey() as { signInWithPasskey: UseMutateFunction<string, Error, void, unknown> }
  const [, setPersistHideMobileAppPromoBanner] = useAtom(persistHideMobileAppPromoBannerAtom)

  const isPendingConnection = connection.isConnecting && connection.variables?.connector === connector
  const isRecent = connectorId === useRecentConnectorId()
  const themeColors = useSporeColors()
  const icon = getIcon({ connector, connectorId, isEmbeddedWalletEnabled, themeColors })
  const text = getConnectorText({ connector, connectorId, t })
  const isDisabled = Boolean(connection.isConnecting && !isIFramed())

  const handleConnectionFn = useMemo(
    () =>
      async function handleWalletConnection() {
        try {
          if (onPress) onPress()

          switch (connectorId) {
            case CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID:
              await signInWithPasskey()
              break
            case CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID:
              setPersistHideMobileAppPromoBanner(true)
              if (!connector) return
              await connection.connectWallet(connector)
              break
            default:
              if (!connector) return
              await connection.connectWallet(connector)
              break
          }
        } catch (e) {
          console.error('[Option.tsx] handleWalletConnection error', e)
        }
      },
    [connector, connectorId, connection, onPress, setPersistHideMobileAppPromoBanner, signInWithPasskey]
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
          isPendingConnection={isPendingConnection}
          isRecent={isRecent}
        />
      </Flex>
      </Trace>
  )
}

function connectStandardWallet(connector: Connector) {
  // playwright 环境下用 setTimeout 规避异步问题
  if (isPlaywrightEnv()) {
    setTimeout(() => connector.connect({}), 1)
  } else {
    connector.connect({})
  }
}
