import {
  attachPoolDetailsTransactionRowWebFields,
  mapExploreRecentTransactionRows,
  mapTokenDetailsSwapTableRow,
} from 'components/Table/mapWebTableRows'
import { PoolTableTransactionType } from 'components/Table/types'
import {
  Chain,
  PoolTransactionType,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { WebTableElementName } from 'uniswap/src/features/telemetry/constants/webTable'
import { isWebTableExternalRowLink } from 'components/Table/webTableRowLink'
import { createGqlPoolTx } from 'uniswap/src/test/fixtures/gql/poolTransactions'
import {
  exploreRecentTxRowTestId,
  poolDetailsTxRowTestId,
  tokenDetailsTxRowTestId,
} from 'uniswap/src/test/fixtures/testIDs'

describe('mapWebTableRows', () => {
  it('should attach explore-recent-tx-row testId and analytics per transaction hash', () => {
    const tx = createGqlPoolTx({
      chain: Chain.Ethereum,
      protocolVersion: ProtocolVersion.V3,
      hash: '0xexplore1',
      timestamp: 1_700_000_000,
      type: PoolTransactionType.Swap,
    })
    const [row] = mapExploreRecentTransactionRows([tx], {
      chainId: 1,
      searchTransactionInput: 'eth',
    })
    expect(row.testId).toBe(exploreRecentTxRowTestId('0xexplore1'))
    expect(row.hash).toBe('0xexplore1')
    expect(row.analytics?.elementName).toBe(WebTableElementName.ExploreRecentTxRow)
    expect(row.analytics?.properties.search_transaction_input).toBe('eth')
    expect(row.analytics?.properties.transaction_list_index).toBe(0)
    expect(row.link).toBeDefined()
    expect(isWebTableExternalRowLink(row.link!)).toBe(true)
  })

  it('should map PoolTxFragment to TokenDetailsSwapTableRow with testId and analytics', () => {
    const tx = createGqlPoolTx({
      chain: Chain.Ethereum,
      protocolVersion: ProtocolVersion.V3,
      hash: '0xtdp1',
      timestamp: 1_700_000_100,
      token0Quantity: '2',
      token1Quantity: '-1',
      type: PoolTransactionType.Swap,
    })
    const row = mapTokenDetailsSwapTableRow(tx, {
      chainId: 1,
      tokenAddress: '0xtoken',
      transactionListIndex: 0,
      transactionListLength: 1,
      activeFilterTypes: ['BUY'],
    })
    expect(row.testId).toBe(tokenDetailsTxRowTestId('0xtdp1'))
    expect(row.analytics?.elementName).toBe(WebTableElementName.TokenDetailsTxRow)
    expect(isWebTableExternalRowLink(row.link!)).toBe(true)
    expect(row.input.amount).toBe(2)
    expect(row.analytics?.properties.active_filter_types).toBe('BUY')
  })

  it('should attach pool-details-tx-row testId and analytics on PDP rows', () => {
    const row = attachPoolDetailsTransactionRowWebFields(
      {
        timestamp: 1,
        transaction: '0xpdp1',
        pool: {
          token0: { id: '0', symbol: 'ETH' },
          token1: { id: '1', symbol: 'USDC' },
        },
        maker: '0xmaker',
        amount0: 1,
        amount1: 2,
        amountUSD: 3,
        type: PoolTableTransactionType.BUY,
      },
      { chainId: 1, transactionListIndex: 0, transactionListLength: 1 },
    )
    expect(row.testId).toBe(poolDetailsTxRowTestId('0xpdp1'))
    expect(row.analytics?.elementName).toBe(WebTableElementName.PoolDetailsTxRow)
    expect(isWebTableExternalRowLink(row.link!)).toBe(true)
    expect(row.analytics?.properties.token0_symbol).toBe('ETH')
  })
})
