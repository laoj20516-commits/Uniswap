import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { ChainId } from '@uniswap/sdk-core'
import { GraphQLClient } from 'graphql-request'
import sinon from 'sinon'

import { V2SubgraphProvider } from '../../../../src'

require('../../../../scripts/load-monorepo-env.cjs')()

describe('SubgraphProvider V2', () => {
  const virtualTokenAddress = '0x0b3e328455c4059eeb9e3f84b5543f74e24e7e1b'

  function constructPool(
    withVirtualToken: boolean,
    trackedReservedEth: string,
    reserveEthOverride?: string,
    reserveUsdOverride?: string
  ) {
    return {
      id: '0xAddress1',
      token0: {
        id: withVirtualToken ? virtualTokenAddress : '0xToken0',
        symbol: withVirtualToken ? 'VIRTUAL' : 'TOKEN0',
      },
      token1: { id: '0xToken1', symbol: 'TOKEN1' },
      totalSupply: '100000',
      trackedReserveETH: trackedReservedEth,
      reserveETH: reserveEthOverride ?? trackedReservedEth,
      reserveUSD: reserveUsdOverride ?? '0.001',
    }
  }

  /** Pool with low trackedReserveETH but non-trivial on-chain reserve (generic “untracked” case). */
  function constructLowTrackedHighReservePool(token0Id: string, trackedEth: string, reserveEth: string) {
    return {
      id: '0xAddress2',
      token0: { id: token0Id, symbol: 'TK0' },
      token1: { id: '0xToken1', symbol: 'TOKEN1' },
      totalSupply: '100000',
      trackedReserveETH: trackedEth,
      reserveETH: reserveEth,
      reserveUSD: '0.001',
    }
  }

  let requestStubMainnet: sinon.SinonStub
  let requestStubBase: sinon.SinonStub
  let subgraphProviderMainnet: V2SubgraphProvider
  let subgraphProviderBase: V2SubgraphProvider

  beforeEach(() => {})

  afterEach(() => {
    sinon.restore()
  })

  it('fetches subgraph pools if trackedReserveETH is above threshold on Base', async () => {
    requestStubBase = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderBase = new V2SubgraphProvider(
      ChainId.BASE,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const highTrackedReserveResponse = {
      pairs: [constructPool(false, '1')],
    }
    const emptyResponse = { pairs: [] }

    // BASE: Virtual x2, min USD, low-tracked+reserveETH, high tracked
    requestStubBase.resolves(emptyResponse)
    requestStubBase.onCall(4).resolves(highTrackedReserveResponse)

    const pools = await subgraphProviderBase.getPools()
    expect(pools.length).toEqual(1)
    expect(pools[0]!.token0.id).not.toEqual(virtualTokenAddress)
  })

  it('fetches 0 subgraph pools if trackedReserveETH is below threshold on Base', async () => {
    requestStubBase = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderBase = new V2SubgraphProvider(
      ChainId.BASE,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const lowTrackedReserveResponse = {
      pairs: [constructPool(false, '0.001', '0.00001')],
    }
    const emptyResponse = { pairs: [] }

    requestStubBase.resolves(emptyResponse)
    requestStubBase.onCall(4).resolves(lowTrackedReserveResponse)

    const pools = await subgraphProviderBase.getPools()
    expect(pools.length).toEqual(0)
  })

  it('fetches 1 subgraph pools if trackedReserveETH is below threshold but Virtual pair on Base', async () => {
    requestStubBase = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderBase = new V2SubgraphProvider(
      ChainId.BASE,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const virtualPoolResponse = {
      pairs: [constructPool(true, '0.001')],
    }
    const emptyResponse = { pairs: [] }

    requestStubBase.resolves(emptyResponse)
    requestStubBase.onCall(0).resolves(virtualPoolResponse)

    const pools = await subgraphProviderBase.getPools()
    expect(pools.length).toEqual(1)
    expect(pools[0]!.token0.id).toEqual(virtualTokenAddress)
  })

  it('fetches subgraph pools if trackedReserveETH is above threshold on Mainnet', async () => {
    requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderMainnet = new V2SubgraphProvider(
      ChainId.MAINNET,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const highTrackedReserveResponse = {
      pairs: [constructPool(false, '1')],
    }
    const emptyResponse = { pairs: [] }

    // MAINNET: min USD, low-tracked+reserveETH, high tracked
    requestStubMainnet.resolves(emptyResponse)
    requestStubMainnet.onCall(2).resolves(highTrackedReserveResponse)

    const pools = await subgraphProviderMainnet.getPools()
    expect(pools.length).toEqual(1)
    expect(pools[0]!.token0.id).not.toEqual(virtualTokenAddress)
  })

  it('fetches 0 subgraph pools if trackedReserveETH is below threshold on Mainnet', async () => {
    requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderMainnet = new V2SubgraphProvider(
      ChainId.MAINNET,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const lowTrackedReserveResponse = {
      pairs: [constructPool(false, '0.001', '0.00001')],
    }
    const emptyResponse = { pairs: [] }

    requestStubMainnet.resolves(emptyResponse)
    requestStubMainnet.onCall(2).resolves(lowTrackedReserveResponse)

    const pools = await subgraphProviderMainnet.getPools()
    expect(pools.length).toEqual(0)
  })

  it('fetches 0 subgraph pools if trackedReserveETH is below threshold but Virtual pair on Mainnet', async () => {
    requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderMainnet = new V2SubgraphProvider(
      ChainId.MAINNET,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const emptyResponse = { pairs: [] }

    // Virtual token queries don't exist on Mainnet, so this should return 0
    requestStubMainnet.resolves(emptyResponse)

    const pools = await subgraphProviderMainnet.getPools()
    expect(pools.length).toEqual(0)
  })

  it('fetches low-tracked pools with meaningful reserveETH (no per-token allowlist)', async () => {
    requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderMainnet = new V2SubgraphProvider(
      ChainId.MAINNET,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const lowTrackedPool = constructLowTrackedHighReservePool(
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      '0.001',
      '0.01'
    )
    const lowTrackedPoolResponse = { pairs: [lowTrackedPool] }
    const emptyResponse = { pairs: [] }

    requestStubMainnet.resolves(emptyResponse)
    requestStubMainnet.onCall(1).resolves(lowTrackedPoolResponse)

    const pools = await subgraphProviderMainnet.getPools()
    expect(pools.length).toEqual(1)
    expect(pools[0]!.token0.id).toEqual(lowTrackedPool.token0.id.toLowerCase())
  })

  it('fetches high USD reserve pools correctly', async () => {
    requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderMainnet = new V2SubgraphProvider(ChainId.MAINNET, 2, 30000, true, 1000, 0.01, 0.0001, 'test_url') // Low USD threshold

    const highUSDPoolResponse = {
      pairs: [
        {
          id: '0xAddress3',
          token0: { id: '0xToken0', symbol: 'TOKEN0' },
          token1: { id: '0xToken1', symbol: 'TOKEN1' },
          totalSupply: '100000',
          trackedReserveETH: '0.001',
          reserveETH: '0.001',
          reserveUSD: '1.0', // High USD value
        },
      ],
    }
    const emptyResponse = { pairs: [] }

    requestStubMainnet.resolves(emptyResponse)
    requestStubMainnet.onCall(0).resolves(highUSDPoolResponse)

    const pools = await subgraphProviderMainnet.getPools()
    expect(pools.length).toEqual(1)
    expect(pools[0]!.reserveUSD).toEqual(1.0)
  })

  it('deduplicates pools that match multiple criteria', async () => {
    requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
    subgraphProviderMainnet = new V2SubgraphProvider(
      ChainId.MAINNET,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )

    const samePool = constructLowTrackedHighReservePool('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '1.0', '1.0')
    const duplicateFromUsdQuery = { pairs: [samePool] }
    const highTrackedReserveResponse = { pairs: [samePool] }
    const emptyResponse = { pairs: [] }

    requestStubMainnet.resolves(emptyResponse)
    requestStubMainnet.onCall(0).resolves(duplicateFromUsdQuery)
    requestStubMainnet.onCall(2).resolves(highTrackedReserveResponse)

    const pools = await subgraphProviderMainnet.getPools()
    expect(pools.length).toEqual(1)
    expect(pools[0]!.token0.id).toEqual(samePool.token0.id.toLowerCase())
  })

  it('isVirtualPairBaseV2Pool tests', async () => {
    // virtual / non-virtual pair address on mainnet fails
    const mainnetSubgraphProviderV2 = new V2SubgraphProvider(
      ChainId.MAINNET,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )
    expect(mainnetSubgraphProviderV2.isVirtualPairBaseV2Pool(constructPool(true, '1'))).toBe(false)
    expect(mainnetSubgraphProviderV2.isVirtualPairBaseV2Pool(constructPool(false, '1'))).toBe(false)

    // virtual pair address on base succeeds / non-virtual fails
    const baseSubgraphProviderV2 = new V2SubgraphProvider(
      ChainId.BASE,
      2,
      30000,
      true,
      1000,
      0.01,
      Number.MAX_VALUE,
      'test_url'
    )
    expect(baseSubgraphProviderV2.isVirtualPairBaseV2Pool(constructPool(true, '1'))).toBe(true)
    expect(baseSubgraphProviderV2.isVirtualPairBaseV2Pool(constructPool(false, '1'))).toBe(false)
  })

  describe('parallel query error handling', () => {
    it('fails entire operation when one query throws an error', async () => {
      requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
      subgraphProviderMainnet = new V2SubgraphProvider(
        ChainId.MAINNET,
        0,
        1000,
        true,
        1000,
        0.01,
        Number.MAX_VALUE,
        'test_url'
      )

      const emptyResponse = { pairs: [] }

      requestStubMainnet.onCall(0).resolves(emptyResponse)
      requestStubMainnet.onCall(1).rejects(new Error('Network error'))
      requestStubMainnet.onCall(2).resolves(emptyResponse)

      await expect(subgraphProviderMainnet.getPools()).rejects.toThrow('Network error')
    })

    it('fails entire operation when one query times out', async () => {
      requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
      subgraphProviderMainnet = new V2SubgraphProvider(
        ChainId.MAINNET,
        0,
        1000,
        true,
        1000,
        0.01,
        Number.MAX_VALUE,
        'test_url'
      )

      const emptyResponse = { pairs: [] }

      requestStubMainnet.onCall(0).resolves(emptyResponse)
      requestStubMainnet.onCall(1).rejects(new Error('timeout'))
      requestStubMainnet.onCall(2).resolves(emptyResponse)

      await expect(subgraphProviderMainnet.getPools()).rejects.toThrow('timeout')
    })

    it('retries entire operation when parallel queries fail', async () => {
      requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
      subgraphProviderMainnet = new V2SubgraphProvider(
        ChainId.MAINNET,
        1,
        1000,
        true,
        1000,
        0.01,
        Number.MAX_VALUE,
        'test_url'
      )

      const highTrackedReserveResponse = {
        pairs: [constructPool(false, '1')],
      }
      const emptyResponse = { pairs: [] }

      requestStubMainnet.onCall(0).rejects(new Error('Network error'))
      requestStubMainnet.onCall(1).rejects(new Error('Network error'))
      requestStubMainnet.onCall(2).rejects(new Error('Network error'))

      requestStubMainnet.onCall(3).resolves(emptyResponse)
      requestStubMainnet.onCall(4).resolves(emptyResponse)
      requestStubMainnet.onCall(5).resolves(highTrackedReserveResponse)
      requestStubMainnet.onCall(6).resolves(emptyResponse)
      requestStubMainnet.onCall(7).resolves(emptyResponse)
      requestStubMainnet.onCall(8).resolves(emptyResponse)

      const pools = await subgraphProviderMainnet.getPools()
      expect(pools.length).toEqual(1)
      expect(pools[0]!.reserve).toEqual(1)
    })

    it('fails after all retries when parallel queries consistently fail', async () => {
      requestStubMainnet = sinon.stub(GraphQLClient.prototype, 'request')
      subgraphProviderMainnet = new V2SubgraphProvider(
        ChainId.MAINNET,
        0,
        1000,
        true,
        1000,
        0.01,
        Number.MAX_VALUE,
        'test_url'
      ) // No retries

      // All attempts fail
      requestStubMainnet.rejects(new Error('Persistent network error'))

      await expect(subgraphProviderMainnet.getPools()).rejects.toThrow('Persistent network error')
    })
  })
})
