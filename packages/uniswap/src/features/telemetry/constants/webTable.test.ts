import { InterfaceElementName } from '@uniswap/analytics-events'
import {
  WEB_TABLE_ROW_ANALYTICS_ELEMENT_NAMES,
  WebTableElementName,
  WebTableExploreInputElementName,
  WebTableExploreTabElementName,
  explorePoolsTableRowAnalytics,
  exploreRecentTxRowAnalytics,
  exploreTokensTableRowAnalytics,
  poolDetailsTxRowAnalytics,
  tokenDetailsTxRowAnalytics,
} from 'uniswap/src/features/telemetry/constants/webTable'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

describe('webTable telemetry constants', () => {
  it('should map WebTableElementName to official InterfaceElementName values', () => {
    expect(WebTableElementName.ExploreTokensRow).toBe(InterfaceElementName.TOKENS_TABLE_ROW)
    expect(WebTableElementName.ExplorePoolsRow).toBe(InterfaceElementName.POOLS_TABLE_ROW)
  })

  it('should map transaction table row element strings to testID prefixes', () => {
    expect(WebTableElementName.ExploreRecentTxRow).toBe(TestID.ExploreRecentTxRow)
    expect(WebTableElementName.TokenDetailsTxRow).toBe(TestID.TokenDetailsTxRow)
    expect(WebTableElementName.PoolDetailsTxRow).toBe(TestID.PoolDetailsTxRow)
  })

  it('should map Explore tab element names to InterfaceElementName', () => {
    expect(WebTableExploreTabElementName.Tokens).toBe(InterfaceElementName.EXPLORE_TOKENS_TAB)
    expect(WebTableExploreTabElementName.Pools).toBe(InterfaceElementName.EXPLORE_POOLS_TAB)
    expect(WebTableExploreTabElementName.Transactions).toBe(
      InterfaceElementName.EXPLORE_TRANSACTIONS_TAB,
    )
  })

  it('should build explore token row analytics with centralized element name', () => {
    const analytics = exploreTokensTableRowAnalytics({
      chain_id: 1,
      token_address: '0xabc',
      token_symbol: 'USDC',
      token_list_index: 0,
      token_list_rank: 1,
      token_list_length: 10,
      time_frame: '1D',
      search_token_address_input: '',
    })
    expect(analytics.elementName).toBe(WebTableElementName.ExploreTokensRow)
    expect(analytics.properties.token_address).toBe('0xabc')
  })

  it('should build explore pool row analytics with centralized element name', () => {
    const analytics = explorePoolsTableRowAnalytics({
      chain_id: 1,
      pool_address: '0xpool',
      pool_list_index: 0,
      pool_list_rank: 1,
      pool_list_length: 5,
      search_pool_input: 'eth',
    })
    expect(analytics.elementName).toBe(WebTableElementName.ExplorePoolsRow)
    expect(analytics.properties.search_pool_input).toBe('eth')
  })

  it('should build transaction table row analytics with centralized element names', () => {
    expect(
      exploreRecentTxRowAnalytics({
        hash: '0x1',
        chain_id: 1,
        transaction_type: 'SWAP',
        transaction_list_index: 0,
        transaction_list_length: 1,
        search_transaction_input: '',
      }).elementName,
    ).toBe(WebTableElementName.ExploreRecentTxRow)
    expect(
      tokenDetailsTxRowAnalytics({
        hash: '0x2',
        chain_id: 1,
        token_address: '0xtoken',
        usd_value: 1,
        maker_address: '0xmaker',
        transaction_list_index: 0,
        transaction_list_length: 1,
        active_filter_types: 'BUY',
      }).elementName,
    ).toBe(WebTableElementName.TokenDetailsTxRow)
    expect(
      poolDetailsTxRowAnalytics({
        chain_id: 1,
        transaction_hash: '0x3',
        transaction_type: 'Buy',
        usd_value: 1,
        maker: '0xmaker',
        token0_symbol: 'A',
        token1_symbol: 'B',
        transaction_list_index: 0,
        transaction_list_length: 1,
      }).elementName,
    ).toBe(WebTableElementName.PoolDetailsTxRow)
  })

  it('should list all row-level analytics element names used by shared Table', () => {
    expect(WEB_TABLE_ROW_ANALYTICS_ELEMENT_NAMES).toEqual([
      WebTableElementName.ExploreTokensRow,
      WebTableElementName.ExplorePoolsRow,
      WebTableElementName.ExploreRecentTxRow,
      WebTableElementName.TokenDetailsTxRow,
      WebTableElementName.PoolDetailsTxRow,
    ])
    expect(WebTableExploreInputElementName.SearchInput).toBe(
      InterfaceElementName.EXPLORE_SEARCH_INPUT,
    )
  })
})
