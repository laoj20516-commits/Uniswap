import { describe, expect, it, jest } from '@jest/globals'

import { Chain } from '../../types/chain.js'
import type { GraphQLContext } from '../server.js'

jest.mock('./tokenProjectBatchService.js', () => ({
  batchQueryTokenProjects: jest.fn(),
}))

import { batchQueryTokenProjects } from './tokenProjectBatchService.js'
import { loadTokenProjectForRequest } from './tokenProjectRequestLoader.js'

const mockBatch = batchQueryTokenProjects as jest.MockedFunction<typeof batchQueryTokenProjects>

function minimalContext(): GraphQLContext {
  return { requestId: 'test-req' } as GraphQLContext
}

describe('tokenProjectRequestLoader', () => {
  it('should coalesce multiple Token.project lookups in one batchQueryTokenProjects call', async () => {
    mockBatch.mockReset()
    mockBatch.mockImplementation(async (tokens) =>
      tokens.map((token) => ({
        project: {
          id: `${token.chain}:${token.address}`,
          __typename: 'TokenProject',
          tokens: [],
        },
        tokenInput: token,
      })),
    )

    const context = minimalContext()
    const tokenA = '0x1000000000000000000000000000000000000001'
    const tokenB = '0x1000000000000000000000000000000000000002'

    const [resultA, resultB] = await Promise.all([
      loadTokenProjectForRequest(context, { chain: Chain.Ethereum, address: tokenA }),
      loadTokenProjectForRequest(context, { chain: Chain.Ethereum, address: tokenB }),
    ])

    expect(mockBatch).toHaveBeenCalledTimes(1)
    expect(mockBatch.mock.calls[0]?.[0]).toHaveLength(2)
    expect(resultA.project?.id).toContain(tokenA)
    expect(resultB.project?.id).toContain(tokenB)
  })
})
