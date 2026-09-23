import { InterfaceElementName } from 'uniswap/src/features/telemetry/events'
import {
  EXPANDO_ROW_HEADER_HEIGHT,
  ExpandoRowHeader,
} from 'components/AccountDrawer/MiniPortfolio/ExpandoRow'
import { PortfolioLogo } from 'components/AccountDrawer/MiniPortfolio/PortfolioLogo'
import PortfolioRow, {
  PORTFOLIO_TOKEN_ROW_HEIGHT,
  PortfolioSkeleton,
} from 'components/AccountDrawer/MiniPortfolio/PortfolioRow'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import {
  buildTokensTabListItems,
  TokensTabListItem,
} from 'components/AccountDrawer/MiniPortfolio/Tokens/tokensTabListItems'
import { DeltaArrow } from 'components/Tokens/TokenDetails/Delta'
import { useTokenBalancesQuery } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { useTokenContextMenu } from 'hooks/useTokenContextMenu'
import { EmptyWalletModule } from 'nft/components/profile/view/EmptyWalletContent'
import { CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import AutoSizer from 'react-virtualized-auto-sizer'
import { areEqual, VariableSizeList } from 'react-window'
import { ThemedText } from 'theme/components'
import { EllipsisTamaguiStyle } from 'theme/components/styles'
import { Flex, Text, Tooltip } from 'ui/src'
import { ContextMenu } from 'uniswap/src/components/menus/ContextMenuV2'
import { ContextMenuTriggerMode } from 'uniswap/src/components/menus/types'
import { NATIVE_TOKEN_PLACEHOLDER } from 'uniswap/src/constants/addresses'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { buildSortedPortfolioBalancesFromQueryData } from 'uniswap/src/features/dataApi/balances'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { portfolioTokenRowTestId, TestID } from 'uniswap/src/test/fixtures/testIDs'
import { getTokenDetailsURL } from 'uniswap/src/utils/linking'
import { useBooleanState } from 'utilities/src/react/useBooleanState'
import { getChainUrlParam } from 'utils/chainParams'
import { NumberType, useFormatter } from 'utils/formatNumbers'

type TokensListData = {
  items: TokensTabListItem[]
  showHiddenTokens: boolean
  toggleHiddenTokens: () => void
}

/** Matches `@types/react-window` `ListChildComponentProps` + typed `itemData` (same pattern as OnchainItemList.web). */
type TokensTabVirtualRowProps = {
  index: number
  style: CSSProperties
  data: TokensListData
}

function getTokensTabItemSize(item: TokensTabListItem): number {
  return item.kind === 'hiddenHeader' ? EXPANDO_ROW_HEADER_HEIGHT : PORTFOLIO_TOKEN_ROW_HEIGHT
}

const TokensTabVirtualRow = memo(function TokensTabVirtualRow({
  index,
  style,
  data,
}: TokensTabVirtualRowProps) {
  const item = data.items[index]
  if (!item) {
    return null
  }

  if (item.kind === 'hiddenHeader') {
    return (
      <Flex style={style}>
        <ExpandoRowHeader
          numItems={item.numItems}
          isExpanded={data.showHiddenTokens}
          toggle={data.toggleHiddenTokens}
        />
      </Flex>
    )
  }

  return (
    <Flex style={style}>
      <TokenRow tokenBalance={item.tokenBalance} />
    </Flex>
  )
}, areEqual)

export default function Tokens() {
  const accountDrawer = useAccountDrawer()
  const { isTestnetModeEnabled } = useEnabledChains()

  const [showHiddenTokens, setShowHiddenTokens] = useState(false)

  // Adaptive path only: read provider query (cacheOnly). AuthenticatedHeader subscribes while the
  // drawer is open; PrefetchBalancesWrapper warms on hover — TokensTab must not subscribe again.
  const adaptiveBalancesQuery = useTokenBalancesQuery({ cacheOnly: true })
  const sortedPortfolioBalances = useMemo(
    () =>
      buildSortedPortfolioBalancesFromQueryData(adaptiveBalancesQuery.data, isTestnetModeEnabled),
    [adaptiveBalancesQuery.data, isTestnetModeEnabled],
  )
  const { balances: visibleBalances, hiddenBalances } = sortedPortfolioBalances

  const isLoading =
    Boolean(adaptiveBalancesQuery.loading) &&
    !adaptiveBalancesQuery.data &&
    visibleBalances.length === 0 &&
    hiddenBalances.length === 0

  const toggleHiddenTokens = useCallback(() => {
    setShowHiddenTokens((prev) => !prev)
  }, [])

  const listItems = useMemo(
    () =>
      buildTokensTabListItems({
        visibleBalances,
        hiddenBalances,
        showHiddenTokens,
      }),
    [visibleBalances, hiddenBalances, showHiddenTokens],
  )

  const listData = useMemo<TokensListData>(
    () => ({
      items: listItems,
      showHiddenTokens,
      toggleHiddenTokens,
    }),
    [listItems, showHiddenTokens, toggleHiddenTokens],
  )

  const listRef = useRef<VariableSizeList>(null)
  const getItemSize = useCallback(
    (index: number) => {
      const item = listItems[index]
      return item ? getTokensTabItemSize(item) : PORTFOLIO_TOKEN_ROW_HEIGHT
    },
    [listItems],
  )

  useEffect(() => {
    listRef.current?.resetAfterIndex(0, true)
  }, [listItems])

  if (isLoading) {
    return <PortfolioSkeleton />
  }

  if (hiddenBalances.length === 0 && visibleBalances.length === 0) {
    return (
      <EmptyWalletModule
        type="token"
        onNavigateClick={accountDrawer.close}
        tokenEmptyActions={{
          primary: { label: <Trans i18nKey="tokens.selector.empty.buy.title" />, path: '/buy' },
          secondary: { label: <Trans i18nKey="common.exploreTokens" />, path: '/tokens' },
        }}
      />
    )
  }

  return (
    <Flex flex={1} width="100%" height="100%" minHeight={0} data-testid={TestID.MiniPortfolioTokensList}>
      <AutoSizer disableWidth>
        {({ height }: { height: number }) => (
          <VariableSizeList
            ref={listRef}
            height={height}
            width="100%"
            itemCount={listItems.length}
            itemSize={getItemSize}
            itemData={listData}
            itemKey={(index, data) => data.items[index]?.key ?? String(index)}
            overscanCount={6}
          >
            {TokensTabVirtualRow}
          </VariableSizeList>
        )}
      </AutoSizer>
    </Flex>
  )
}

function TokenRow({ tokenBalance }: { tokenBalance: PortfolioBalance }) {
  const { t } = useTranslation()
  const { formatDelta, formatNumber } = useFormatter()
  const { isTestnetModeEnabled } = useEnabledChains()
  const navigate = useNavigate()
  const accountDrawer = useAccountDrawer()

  const {
    value: contextMenuIsOpen,
    setTrue: openContextMenu,
    setFalse: closeContextMenu,
  } = useBooleanState(false)
  const menuItems = useTokenContextMenu({
    tokenBalance,
  })

  const currency = tokenBalance.currencyInfo.currency
  const { chainId, name, symbol, isNative } = currency
  const percentChange24 = tokenBalance.relativeChange24 ?? 0
  const tokenAddress = isNative ? NATIVE_TOKEN_PLACEHOLDER : currency.address

  const navigateToTokenDetails = useCallback(async () => {
    if (isTestnetModeEnabled) {
      return
    }

    navigate(
      getTokenDetailsURL({
        address: tokenAddress,
        chain: chainId,
        chainUrlParam: getChainUrlParam(chainId),
        inputAddress: tokenAddress,
      }),
    )
    accountDrawer.close()
  }, [accountDrawer, isTestnetModeEnabled, navigate, tokenAddress, chainId])

  const portfolioRow = (
    <PortfolioRow
      testID={portfolioTokenRowTestId(chainId, tokenAddress)}
      left={<PortfolioLogo chainId={chainId} currencies={[currency]} size={40} />}
      title={
        <Text variant="subheading2" {...EllipsisTamaguiStyle}>
          {name}
        </Text>
      }
      descriptor={
        <Text variant="body2" color="$neutral2" {...EllipsisTamaguiStyle}>
          {formatNumber({
            input: tokenBalance.quantity,
            type: NumberType.TokenNonTx,
          })}{' '}
          {symbol}
        </Text>
      }
      onClick={navigateToTokenDetails}
      right={
        tokenBalance.balanceUSD && (
          <>
            <ThemedText.SubHeader>
              {formatNumber({
                input: tokenBalance.balanceUSD,
                type: NumberType.PortfolioBalance,
              })}
            </ThemedText.SubHeader>
            <Flex row justifyContent="flex-end" alignItems="center">
              <DeltaArrow delta={percentChange24} formattedDelta={formatDelta(percentChange24)} />
              <ThemedText.BodySecondary>{formatDelta(percentChange24)}</ThemedText.BodySecondary>
            </Flex>
          </>
        )
      }
    />
  )

  return (
    <Trace
      logPress
      element={InterfaceElementName.MINI_PORTFOLIO_TOKEN_ROW}
      properties={{
        chain_id: chainId,
        token_name: name,
        address: tokenAddress,
      }}
    >
      {isTestnetModeEnabled ? (
        <Tooltip placement="right" delay={{ open: 2000 }}>
          <Tooltip.Content>
            <Text variant="body4">{t('token.details.testnet.unsupported')}</Text>
            <Tooltip.Arrow />
          </Tooltip.Content>
          <Tooltip.Trigger>{portfolioRow}</Tooltip.Trigger>
        </Tooltip>
      ) : (
        <ContextMenu
          menuItems={menuItems}
          triggerMode={ContextMenuTriggerMode.Secondary}
          isOpen={contextMenuIsOpen}
          closeMenu={closeContextMenu}
          openMenu={openContextMenu}
        >
          {portfolioRow}
        </ContextMenu>
      )}
    </Trace>
  )
}
