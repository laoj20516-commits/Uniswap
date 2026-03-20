import {
  EmptyActivityIcon,
  EmptyNftsIcon,
  EmptyPoolsIcon,
  EmptyTokensIcon,
} from 'nft/components/profile/view/icons'
import { useCallback } from 'react'
import { Trans } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Button } from 'ui/src'
import { Flex } from 'ui/src/components/layout'
import { Text } from 'ui/src/components/text'

type EmptyWalletContent = {
  title: React.ReactNode
  subtitle: React.ReactNode
  actionText?: React.ReactNode
  urlPath?: string
  icon: React.ReactNode
}

type EmptyWalletContentType = 'nft' | 'token' | 'activity' | 'pool'

const EMPTY_WALLET_CONTENT: { [key in EmptyWalletContentType]: EmptyWalletContent } = {
  nft: {
    title: <Trans i18nKey="nfts.noneYet" />,
    subtitle: <Trans i18nKey="nft.buyTransferNFTToStart" />,
    actionText: <Trans i18nKey="nft.explore" />,
    urlPath: '/nfts',
    icon: <EmptyNftsIcon />,
  },
  token: {
    title: <Trans i18nKey="tokens.selector.empty.title" />,
    subtitle: <Trans i18nKey="nft.buyTransferTokensToStart" />,
    actionText: <Trans i18nKey="common.exploreTokens" />,
    urlPath: '/tokens',
    icon: <EmptyTokensIcon />,
  },
  activity: {
    title: <Trans i18nKey="common.noActivity" />,
    subtitle: <Trans i18nKey="nft.willAppearHere" />,
    icon: <EmptyActivityIcon />,
  },
  pool: {
    title: <Trans i18nKey="nft.noPools" />,
    subtitle: <Trans i18nKey="pool.openToStart" />,
    actionText: <Trans i18nKey="pool.newPosition.plus" />,
    urlPath: '/pool',
    icon: <EmptyPoolsIcon />,
  },
}

/** Optional overrides for token empty state: e.g. primary = Buy crypto (/buy), secondary = Explore tokens (/tokens). */
/* eslint-disable-next-line import/no-unused-modules -- type used by EmptyWalletContentProps and callers */
type TokenEmptyActions = {
  primary: { label: React.ReactNode; path: string }
  secondary: { label: React.ReactNode; path: string }
}

interface EmptyWalletContentProps {
  type?: EmptyWalletContentType
  onNavigateClick?: () => void
  /** When type="token", show Buy + Explore actions (launch MoonPay/buy flow + explore tokens) instead of single CTA. */
  tokenEmptyActions?: TokenEmptyActions
}

export const EmptyWalletModule = ({
  type = 'nft',
  onNavigateClick,
  tokenEmptyActions,
}: EmptyWalletContentProps) => {
  const navigate = useNavigate()
  const content = EMPTY_WALLET_CONTENT[type]

  const actionButtonClick = useCallback(
    (path: string) => {
      onNavigateClick?.()
      navigate(path)
    },
    [navigate, onNavigateClick],
  )

  const showTokenActions =
    type === 'token' && tokenEmptyActions != null
  const primaryClick = useCallback(
    () => actionButtonClick(showTokenActions ? tokenEmptyActions!.primary.path : content.urlPath ?? ''),
    [showTokenActions, tokenEmptyActions, content.urlPath, actionButtonClick],
  )
  const secondaryClick = useCallback(
    () => (showTokenActions ? actionButtonClick(tokenEmptyActions!.secondary.path) : undefined),
    [showTokenActions, tokenEmptyActions, actionButtonClick],
  )

  return (
    <Flex
      alignItems="center"
      justifyContent="center"
      height="100%"
      width="100%"
      px="$spacing12"
      $sm={{ pt: '$spacing8' }}
    >
      {content.icon}
      <Text variant="subheading2" textAlign="center" mt="$spacing12">
        {content.title}
      </Text>
      <Text variant="body3" textAlign="center" mt="$spacing8" color="$neutral2">
        {content.subtitle}
      </Text>
      {(content.actionText || showTokenActions) && (
        <Flex mt="$spacing20" gap="$spacing12" flexDirection="column" alignItems="stretch">
          {showTokenActions ? (
            <>
              <Button
                data-testid="empty-wallet-buy-crypto-button"
                variant="branded"
                onPress={primaryClick}
              >
                {tokenEmptyActions.primary.label}
              </Button>
              <Button
                data-testid="empty-wallet-explore-tokens-button"
                emphasis="secondary"
                onPress={secondaryClick}
              >
                {tokenEmptyActions.secondary.label}
              </Button>
            </>
          ) : (
            content.urlPath && (
              <Button
                data-testid="nft-explore-nfts-button"
                variant="branded"
                onPress={primaryClick}
              >
                {content.actionText}
              </Button>
            )
          )}
        </Flex>
      )}
    </Flex>
  )
}
