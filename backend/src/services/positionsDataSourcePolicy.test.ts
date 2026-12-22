import { describe, expect, it, beforeEach, afterEach } from '@jest/globals'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import {
  resolveGetPositionApiTimeoutMs,
  resolveListPositionsSubgraphTimeoutMs,
  shouldFetchV4TokenIdFromPositionManagerFirst,
  shouldSkipIndexedPositionLookups,
  shouldUseExternalApiForGetPosition,
  shouldUseSubgraphForListPositions,
} from './positionsDataSourcePolicy.js'

describe('positionsDataSourcePolicy', () => {
  const saved = { ...process.env }

  beforeEach(() => {
    process.env = { ...saved }
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    delete process.env.POSITIONS_SKIP_INDEXED_LOOKUPS
    delete process.env.POSITIONS_SKIP_INDEXED_LOOKUPS_ON_ANVIL
    delete process.env.POSITIONS_V4_TOKEN_ID_ONCHAIN_FIRST
    delete process.env.LIST_POSITIONS_SUBGRAPH_TIMEOUT_CEILING_MS
  })

  afterEach(() => {
    process.env = { ...saved }
  })

  it('should skip indexed lookups on Anvil exclusive by default', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    expect(shouldSkipIndexedPositionLookups()).toBe(true)
    expect(shouldUseSubgraphForListPositions(true)).toBe(false)
    expect(shouldUseExternalApiForGetPosition(true)).toBe(false)
    expect(resolveListPositionsSubgraphTimeoutMs(10_000)).toBe(0)
    expect(resolveGetPositionApiTimeoutMs(10_000)).toBe(0)
  })

  it('should cap list subgraph timeout when indexed lookups allowed', () => {
    expect(resolveListPositionsSubgraphTimeoutMs(10_000)).toBe(2_500)
  })

  it('should prefer PositionManager first for V4 tokenId by default', () => {
    expect(shouldFetchV4TokenIdFromPositionManagerFirst(ProtocolVersion.V4, '42')).toBe(true)
  })

  it('should not prefer PositionManager for V2 pair lookups', () => {
    expect(shouldFetchV4TokenIdFromPositionManagerFirst(ProtocolVersion.V2, '42')).toBe(false)
    expect(shouldFetchV4TokenIdFromPositionManagerFirst(ProtocolVersion.V4, undefined)).toBe(false)
  })
})
