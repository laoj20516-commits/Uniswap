import { Percent } from '@uniswap/sdk-core'
import { createElement } from 'react'
import {
  PoolTableTransactionType,
  type PoolDetailsTransactionTableRow,
  type PoolExploreTableRow,
  type TokenExploreTableRow,
  type WebTableCell,
  type WebTableRowData,
  type WebTableRowFields,
} from 'components/Table/types'
import {
  mapExploreRecentTransactionRows,
  mapTokenDetailsSwapTableRow,
} from 'components/Table/mapWebTableRows'
import {
  WebTableElementName,
  exploreTokensTableRowAnalytics,
  type WebTableAnalyticsProperties,
} from 'uniswap/src/features/telemetry/constants/webTable'
import {
  Chain,
  PoolTransactionType,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  exploreRecentTxRowTestId,
  poolDetailsTxRowTestId,
  poolExploreTableRowTestId,
  tokenDetailsTxRowTestId,
  tokenExploreTableRowTestId,
} from 'uniswap/src/test/fixtures/testIDs'
import { createGqlPoolTx } from 'uniswap/src/test/fixtures/gql/poolTransactions'

/** Placeholder cell content — production uses real React elements from table column renderers. */
const tableRowCellPlaceholder = createElement('span')

function assertWebTableRow<T extends WebTableRowData>(row: T): WebTableRowFields {
  return row
}

describe('WebTable row types', () => {
  it('should read optional web fields from WebTableRowData without casting', () => {
    const analytics = exploreTokensTableRowAnalytics({
      chain_id: 1,
      token_address: '0xabc',
      token_list_index: 0,
      token_list_rank: 1,
      token_list_length: 1,
      time_frame: '1D',
      search_token_address_input: '',
    })
    const row = assertWebTableRow({
      index: 1,
      link: '/explore/tokens/ethereum/0xabc',
      testId: tokenExploreTableRowTestId('0xabc'),
      analytics,
    })

    expect(row.link).toBe('/explore/tokens/ethereum/0xabc')
    expect(row.testId).toBe(tokenExploreTableRowTestId('0xabc'))
    expect(row.analytics?.elementName).toBe(WebTableElementName.ExploreTokensRow)
    expect(row.analytics?.properties).toEqual(
      analytics.properties satisfies WebTableAnalyticsProperties,
    )
  })

  it('should accept TokenExploreTableRow as WebTableRowData', () => {
    const row: TokenExploreTableRow = {
      index: 1,
      tokenDescription: tableRowCellPlaceholder,
      price: 1,
      percentChange1hr: tableRowCellPlaceholder,
      percentChange1d: tableRowCellPlaceholder,
      fdv: 1,
      volume: 1,
      sparkline: tableRowCellPlaceholder,
      link: '/token',
      linkState: {},
      testId: tokenExploreTableRowTestId('0x1'),
    }
    expect(assertWebTableRow(row).link).toBe('/token')
  })

  it('should accept PoolExploreTableRow with required link and optional telemetry', () => {
    const row: PoolExploreTableRow = {
      index: 2,
      poolDescription: tableRowCellPlaceholder,
      tvl: 100,
      apr: new Percent(1, 100),
      volume24h: 10,
      volume30d: 20,
      link: '/pool',
      testId: poolExploreTableRowTestId('0xpool'),
    }
    expect(assertWebTableRow(row).testId).toBe(poolExploreTableRowTestId('0xpool'))
  })

  it('should accept ExploreRecentTransactionRow with testId and analytics from mapWebTableRows', () => {
    const tx = createGqlPoolTx({
      chain: Chain.Ethereum,
      protocolVersion: ProtocolVersion.V3,
      hash: '0xhash',
      timestamp: 1,
    })
    const [row] = mapExploreRecentTransactionRows([tx], {
      chainId: 1,
      searchTransactionInput: '',
    })
    expect(assertWebTableRow(row).testId).toBe(exploreRecentTxRowTestId('0xhash'))
    expect(row.analytics?.elementName).toBe(WebTableElementName.ExploreRecentTxRow)
  })

  it('should accept PoolDetailsTransactionTableRow with testId', () => {
    const row: PoolDetailsTransactionTableRow = {
      timestamp: 1,
      transaction: '0xabc',
      link: 'https://etherscan.io/tx/0xabc',
      testId: poolDetailsTxRowTestId('0xabc'),
      pool: {
        token0: { id: '0', symbol: 'A' },
        token1: { id: '1', symbol: 'B' },
      },
      maker: '0xmaker',
      amount0: 1,
      amount1: 2,
      amountUSD: 3,
      type: PoolTableTransactionType.BUY,
    }
    expect(assertWebTableRow(row).testId).toBe(poolDetailsTxRowTestId('0xabc'))
  })

  it('should type WebTableCell with unknown accessor values for flexRender', () => {
    type CellCheck = WebTableCell<PoolDetailsTransactionTableRow>
    const _cell: CellCheck | undefined = undefined
    expect(_cell).toBeUndefined()
  })

  it('should accept TokenDetailsSwapTableRow from production mapper with row-level explorer link', () => {
    const tx = createGqlPoolTx({
      chain: Chain.Ethereum,
      protocolVersion: ProtocolVersion.V3,
      hash: '0xhash',
      timestamp: 1,
      type: PoolTransactionType.Swap,
    })
    const row = mapTokenDetailsSwapTableRow(tx, {
      chainId: 1,
      tokenAddress: '0xtoken',
      transactionListIndex: 0,
      transactionListLength: 1,
      activeFilterTypes: ['BUY'],
    })
    expect(assertWebTableRow(row).testId).toBe(tokenDetailsTxRowTestId('0xhash'))
    expect(row.analytics?.elementName).toBe(WebTableElementName.TokenDetailsTxRow)
    expect(row.link).toMatch(/^https?:\/\//)
  })
})
