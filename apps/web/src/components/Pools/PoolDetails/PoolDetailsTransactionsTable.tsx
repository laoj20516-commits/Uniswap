import { createColumnHelper } from '@tanstack/react-table'
import { Table } from 'components/Table'
import { Cell } from 'components/Table/Cell'
import { Filter } from 'components/Table/Filter'
import {
  ClickableHeaderRow,
  FilterHeaderRow,
  HeaderArrow,
  HeaderSortText,
  TableText,
  TimestampCell,
} from 'components/Table/styled'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import {
  DEFAULT_POOL_TX_SORT_STATE,
  PoolTableTransaction,
  PoolTableTransactionType,
  PoolTxSortField,
  PoolTxTableSortState,
  usePoolTransactions,
} from 'graphql/data/pools/usePoolTransactions'
import { OrderDirection, supportedChainIdFromGQLChain } from 'graphql/data/util'
import styledComponents from 'lib/styled-components'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Trans } from 'react-i18next'
import { ExternalLink } from 'theme/components/Links'
import { Flex, Text, styled, useMedia } from 'ui/src'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import {
  ProtocolVersion,
  Token,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useAppFiatCurrency } from 'uniswap/src/features/fiatCurrency/hooks'
import { ExplorerDataType, getExplorerLink } from 'uniswap/src/utils/linking'
import { PDP_IN_VIEW_THRESHOLD } from 'components/Pools/PoolDetails/pdpInViewConstants'
import { shortenAddress } from 'utilities/src/addresses'
import { useChainIdFromUrlParam } from 'utils/chainParams'
import { NumberType, useFormatter } from 'utils/formatNumbers'

const StyledExternalLink = styledComponents(ExternalLink)`
  color: ${({ theme }) => theme.neutral2};
  stroke: ${({ theme }) => theme.neutral2};
`

const TableWrapper = styled(Flex, {
  minHeight: 256,
})

enum PoolTransactionColumn {
  Timestamp = 0,
  Type = 1,
  MakerAddress = 2,
  FiatValue = 3,
  InputAmount = 4,
  OutputAmount = 5,
}

const PoolTransactionColumnWidth: { [key in PoolTransactionColumn]: number } = {
  [PoolTransactionColumn.Timestamp]: 80,
  [PoolTransactionColumn.Type]: 90,
  [PoolTransactionColumn.MakerAddress]: 125,
  [PoolTransactionColumn.FiatValue]: 125,
  [PoolTransactionColumn.InputAmount]: 125,
  [PoolTransactionColumn.OutputAmount]: 125,
}

function comparePoolTokens(tokenA: PoolTableTransaction['pool']['token0'], tokenB?: Token) {
  if (tokenB?.address === NATIVE_CHAIN_ID) {
    const chainId = supportedChainIdFromGQLChain(tokenB.chain)
    return (
      chainId &&
      tokenA.id?.toLowerCase() === WRAPPED_NATIVE_CURRENCY[chainId]?.address.toLowerCase()
    )
  }
  return tokenA.id?.toLowerCase() === tokenB?.address?.toLowerCase()
}

export function PoolDetailsTransactionsTable({
  poolAddress,
  token0,
  token1,
  protocolVersion,
}: {
  poolAddress: string
  token0?: Token
  token1?: Token
  protocolVersion?: ProtocolVersion
}) {
  const chainId = useChainIdFromUrlParam() ?? UniverseChainId.Mainnet
  const activeLocalCurrency = useAppFiatCurrency()
  const { formatNumber, formatFiatPrice } = useFormatter()
  const [filterModalIsOpen, toggleFilterModal] = useReducer((s) => !s, false)
  const filterAnchorRef = useRef<HTMLDivElement>(null)
  const [filter, setFilters] = useState<PoolTableTransactionType[]>([
    PoolTableTransactionType.BUY,
    PoolTableTransactionType.SELL,
    PoolTableTransactionType.REMOVE,
    PoolTableTransactionType.ADD,
  ])
  const [sortState, setSortState] = useState<PoolTxTableSortState>(DEFAULT_POOL_TX_SORT_STATE)
  const [hasInteracted, setHasInteracted] = useState(false)
  const [isTableInView, setIsTableInView] = useState(false)
  const tableContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = tableContainerRef.current
    if (!node) {
      return () => undefined
    }
    if (typeof IntersectionObserver === 'undefined') {
      setIsTableInView(true)
      return () => undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsTableInView(true)
          observer.disconnect()
        }
      },
      { threshold: PDP_IN_VIEW_THRESHOLD },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const skipPoolTransactionsQuery = !(isTableInView || hasInteracted)
  const handleSetFilters = useCallback((nextFilters: PoolTableTransactionType[]) => {
    setHasInteracted(true)
    setFilters(nextFilters)
  }, [])

  const handleSortColumn = useCallback((sortBy: PoolTxSortField) => {
    setHasInteracted(true)
    setSortState((prev) => {
      if (prev.sortBy === sortBy) {
        return { ...prev, sortDirection: prev.sortDirection === OrderDirection.Asc ? OrderDirection.Desc : OrderDirection.Asc }
      }
      return { sortBy, sortDirection: OrderDirection.Desc }
    })
  }, [])

  const { transactions, loading, loadMore, error } = usePoolTransactions(
    poolAddress,
    chainId,
    filter,
    token0,
    protocolVersion,
    undefined,
    sortState,
    skipPoolTransactionsQuery,
  )

  const showLoadingSkeleton = loading || !!error
  const columns = useMemo(() => {
    const columnHelper = createColumnHelper<PoolTableTransaction>()
    return [
      columnHelper.accessor((row) => row, {
        id: 'timestamp',
        size: PoolTransactionColumnWidth[PoolTransactionColumn.Timestamp],
        header: () => (
          <Cell justifyContent="flex-start">
            <ClickableHeaderRow justifyContent="flex-start" onPress={() => handleSortColumn(PoolTxSortField.Timestamp)} group>
              <HeaderArrow
                orderDirection={sortState.sortDirection as 'asc' | 'desc'}
                size={14}
                opacity={sortState.sortBy === PoolTxSortField.Timestamp ? 1 : 0}
              />
              <HeaderSortText active={sortState.sortBy === PoolTxSortField.Timestamp} variant="body3">
                <Trans i18nKey="common.time" />
              </HeaderSortText>
            </ClickableHeaderRow>
          </Cell>
        ),
        cell: (row) => (
          <Cell loading={showLoadingSkeleton} justifyContent="flex-start">
            <TimestampCell
              timestamp={Number(row.getValue?.().timestamp)}
              link={getExplorerLink(
                chainId,
                row.getValue?.().transaction,
                ExplorerDataType.TRANSACTION,
              )}
            />
          </Cell>
        ),
      }),
      columnHelper.accessor(
        (row) => {
          let color, text
          if (row.type === PoolTableTransactionType.BUY) {
            color = '$statusSuccess'
            text = (
              <span>
                <Trans i18nKey="common.buy.label" />
                &nbsp;{token0?.symbol}
              </span>
            )
          } else if (row.type === PoolTableTransactionType.SELL) {
            color = '$statusCritical'
            text = (
              <span>
                <Trans i18nKey="common.sell.label" />
                &nbsp;{token0?.symbol}
              </span>
            )
          } else {
            color = row.type === PoolTableTransactionType.ADD ? '$statusSuccess' : '$statusCritical'
            text =
              row.type === PoolTableTransactionType.ADD ? (
                <Trans i18nKey="common.add.label" />
              ) : (
                <Trans i18nKey="common.remove.label" />
              )
          }
          return <TableText color={color}>{text}</TableText>
        },
        {
          id: 'swap-type',
          size: PoolTransactionColumnWidth[PoolTransactionColumn.Type],
          header: () => (
            <Cell justifyContent="flex-start">
              <FilterHeaderRow
                clickable={filterModalIsOpen}
                onPress={() => toggleFilterModal()}
                ref={filterAnchorRef}
              >
                <Filter
                  allFilters={Object.values(PoolTableTransactionType)}
                  activeFilter={filter}
                  setFilters={handleSetFilters}
                  isOpen={filterModalIsOpen}
                  toggleFilterModal={toggleFilterModal}
                  anchorRef={filterAnchorRef}
                />
                <Text variant="body3" color="$neutral1">
                  <Trans i18nKey="common.type.label" />
                </Text>
              </FilterHeaderRow>
            </Cell>
          ),
          cell: (PoolTransactionTableType) => (
            <Cell loading={showLoadingSkeleton} justifyContent="flex-start">
              {PoolTransactionTableType.getValue?.()}
            </Cell>
          ),
        },
      ),
      columnHelper.accessor((row) => row.amountUSD, {
        id: 'fiat-value',
        maxSize: PoolTransactionColumnWidth[PoolTransactionColumn.FiatValue],
        header: () => (
          <Cell justifyContent="flex-end" grow>
            <ClickableHeaderRow onPress={() => handleSortColumn(PoolTxSortField.UsdValue)} group>
              <HeaderArrow
                orderDirection={sortState.sortDirection as 'asc' | 'desc'}
                size={14}
                opacity={sortState.sortBy === PoolTxSortField.UsdValue ? 1 : 0}
              />
              <HeaderSortText active={sortState.sortBy === PoolTxSortField.UsdValue} variant="body3">
                {activeLocalCurrency}
              </HeaderSortText>
            </ClickableHeaderRow>
          </Cell>
        ),
        cell: (fiat) => (
          <Cell loading={showLoadingSkeleton} justifyContent="flex-end" grow>
            <TableText>{formatFiatPrice({ price: fiat.getValue?.() })}</TableText>
          </Cell>
        ),
      }),
      columnHelper.accessor(
        (row) => (comparePoolTokens(row.pool.token0, token0) ? row.amount0 : row.amount1),
        {
          id: 'input-amount',
          maxSize: PoolTransactionColumnWidth[PoolTransactionColumn.InputAmount],
          header: () => (
            <Cell loading={showLoadingSkeleton} justifyContent="flex-end" grow>
              <ClickableHeaderRow onPress={() => handleSortColumn(PoolTxSortField.Token0Quantity)} group>
                <HeaderArrow
                  orderDirection={sortState.sortDirection as 'asc' | 'desc'}
                  size={14}
                  opacity={sortState.sortBy === PoolTxSortField.Token0Quantity ? 1 : 0}
                />
                <HeaderSortText active={sortState.sortBy === PoolTxSortField.Token0Quantity} variant="body3">
                  {token0?.symbol}
                </HeaderSortText>
              </ClickableHeaderRow>
            </Cell>
          ),
          cell: (inputTokenAmount) => (
            <Cell loading={showLoadingSkeleton} justifyContent="flex-end" grow>
              <TableText>
                {formatNumber({
                  input: Math.abs(inputTokenAmount.getValue?.() ?? 0),
                  type: NumberType.TokenTx,
                })}
              </TableText>
            </Cell>
          ),
        },
      ),
      columnHelper.accessor(
        (row) => (comparePoolTokens(row.pool.token0, token0) ? row.amount1 : row.amount0),
        {
          id: 'output-amount',
          maxSize: PoolTransactionColumnWidth[PoolTransactionColumn.OutputAmount],
          header: () => (
            <Cell loading={showLoadingSkeleton} justifyContent="flex-end" grow>
              <ClickableHeaderRow onPress={() => handleSortColumn(PoolTxSortField.Token1Quantity)} group>
                <HeaderArrow
                  orderDirection={sortState.sortDirection as 'asc' | 'desc'}
                  size={14}
                  opacity={sortState.sortBy === PoolTxSortField.Token1Quantity ? 1 : 0}
                />
                <HeaderSortText active={sortState.sortBy === PoolTxSortField.Token1Quantity} variant="body3">
                  {token1?.symbol}
                </HeaderSortText>
              </ClickableHeaderRow>
            </Cell>
          ),
          cell: (outputTokenAmount) => (
            <Cell loading={showLoadingSkeleton} justifyContent="flex-end" grow>
              <TableText>
                {formatNumber({
                  input: Math.abs(outputTokenAmount.getValue?.() ?? 0),
                  type: NumberType.TokenTx,
                })}
              </TableText>
            </Cell>
          ),
        },
      ),
      columnHelper.accessor((row) => row.maker, {
        id: 'maker-address',
        maxSize: PoolTransactionColumnWidth[PoolTransactionColumn.MakerAddress],
        header: () => (
          <Cell justifyContent="flex-end" grow>
            <Text variant="body3" color="$neutral1">
              <Trans i18nKey="common.wallet.label" />
            </Text>
          </Cell>
        ),
        cell: (makerAddress) => (
          <Cell loading={showLoadingSkeleton} justifyContent="flex-end" grow>
            <StyledExternalLink
              href={getExplorerLink(chainId, makerAddress.getValue?.(), ExplorerDataType.ADDRESS)}
            >
              <TableText>{shortenAddress(makerAddress.getValue?.(), 0, 4)}</TableText>
            </StyledExternalLink>
          </Cell>
        ),
      }),
    ]
  }, [
    activeLocalCurrency,
    chainId,
    filter,
    filterModalIsOpen,
    formatFiatPrice,
    formatNumber,
    handleSortColumn,
    handleSetFilters,
    showLoadingSkeleton,
    sortState,
    token0,
    token1?.symbol,
  ])

  const media = useMedia()

  return (
    <TableWrapper ref={tableContainerRef} data-testid={TestID.PoolDetailsTransactionsTable}>
      <Table
        columns={columns}
        data={transactions}
        loading={loading}
        error={error}
        loadMore={loadMore}
        maxHeight={600}
        defaultPinnedColumns={['timestamp', 'swap-type']}
        forcePinning={media.xxl}
      />
    </TableWrapper>
  )
}
