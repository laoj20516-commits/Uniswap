/**
 * ListPositions must never fabricate owner positions from the full local pool universe —
 * that sync-blocked Express (:4000 /health) after Create navigated to /positions.
 */
import { describe, expect, it, jest } from '@jest/globals'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getListPositions } from './listPositionsService.js'

jest.mock('../graphql/services/listPositionsService.subgraph.js', () => ({
  fetchPositionsFromSubgraph: jest.fn(async () => []),
  getPositionStatus: jest.fn(),
  isPositionHidden: jest.fn(() => false),
}))

jest.mock('./listPositionsService.v4PositionManager.js', () => ({
  fetchV4PositionsFromPositionManager: jest.fn(async () => []),
  fetchV4PositionFromPositionManager: jest.fn(async () => null),
}))

jest.mock('../graphql/services/localDataService.js', () => ({
  getLocalPoolsByChainId: jest.fn(() => {
    throw new Error('ListPositions must not scan local pools for owner positions')
  }),
}))

describe('getListPositions local owner integrity', () => {
  it('should return quickly without scanning local pools when local has no owner LP data', async () => {
    const started = Date.now()
    const result = await getListPositions(
      {
        address: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        chainIds: [1, 10, 8453, 42161],
        protocolVersions: [ProtocolVersion.V2, ProtocolVersion.V3, ProtocolVersion.V4],
        pageSize: 50,
      },
      {
        useSubgraph: true,
        enableCache: false,
        enableDetailedLogging: false,
        subgraphTimeout: 50,
      },
    )
    const elapsedMs = Date.now() - started
    expect(result.positions).toEqual([])
    expect(elapsedMs).toBeLessThan(5_000)
  })
})
