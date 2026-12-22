import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { Chain } from '../../types/graphql.js'
import {
  fetchTokenProjectsFromOfficialGateway,
  readTokenProjectsUpstreamEnv,
  shouldForwardTokenProjectsToOfficialGateway,
  toOfficialGatewayContractAddress,
} from './upstreamTokenProjectsGateway.js'

describe('upstreamTokenProjectsGateway', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('should map native placeholders to null for official gateway', () => {
    expect(toOfficialGatewayContractAddress(Chain.Ethereum, null)).toBe(null)
    expect(toOfficialGatewayContractAddress(Chain.Ethereum, DEFAULT_NATIVE_ADDRESS)).toBe(null)
    expect(
      toOfficialGatewayContractAddress(
        Chain.Ethereum,
        '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      ),
    ).toBe('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')
  })

  it('should return official projects when upstream POST succeeds', async () => {
    const mockProjects = [{ id: 'VG9rZW5Qcm9qZWN0OmV0aA==', tokens: [] }]
    const axios = await import('axios')
    jest.spyOn(axios.default, 'post').mockResolvedValue({
      status: 200,
      data: { data: { tokenProjects: mockProjects } },
    })

    const result = await fetchTokenProjectsFromOfficialGateway(
      [{ chain: 'ETHEREUM', address: null }],
      {
        env: {
          enabled: true,
          graphqlUrl: 'https://graphql.interface.gateway.uniswap.org/v1/graphql',
          origin: 'https://app.uniswap.org',
          timeoutMs: 18_000,
        },
      },
    )
    expect(result).toEqual(mockProjects)
    expect(axios.default.post).toHaveBeenCalledWith(
      'https://graphql.interface.gateway.uniswap.org/v1/graphql',
      expect.objectContaining({
        operationName: 'TokenProjects',
        variables: { contracts: [{ chain: 'ETHEREUM', address: null }] },
      }),
      expect.any(Object),
    )
  })

  it('should disable upstream when TOKEN_PROJECTS_UPSTREAM_ENABLED is false', () => {
    const previous = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'
    try {
      expect(readTokenProjectsUpstreamEnv().enabled).toBe(false)
    } finally {
      if (previous === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previous
      }
    }
  })

  it('should disable upstream when USE_LOCAL_ONLY is true', () => {
    const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    const previousLocalOnly = process.env.USE_LOCAL_ONLY
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'true'
    process.env.USE_LOCAL_ONLY = 'true'
    try {
      expect(shouldForwardTokenProjectsToOfficialGateway()).toBe(false)
    } finally {
      if (previousUpstream === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
      }
      if (previousLocalOnly === undefined) {
        delete process.env.USE_LOCAL_ONLY
      } else {
        process.env.USE_LOCAL_ONLY = previousLocalOnly
      }
    }
  })

  it('should enable upstream by default when flag is unset', () => {
    const previous = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    try {
      expect(readTokenProjectsUpstreamEnv().enabled).toBe(true)
      expect(readTokenProjectsUpstreamEnv().graphqlUrl).toContain('graphql')
    } finally {
      if (previous === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previous
      }
    }
  })

  it('should retry on transient ECONNRESET then return projects', async () => {
    const mockProjects = [{ id: 'VG9rZW5Qcm9qZWN0OmV0aA==', tokens: [] }]
    const axios = await import('axios')
    const err = Object.assign(new Error('read ECONNRESET'), {
      code: 'ECONNRESET',
      isAxiosError: true,
    })
    const post = jest
      .spyOn(axios.default, 'post')
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({
        status: 200,
        data: { data: { tokenProjects: mockProjects } },
      })

    const result = await fetchTokenProjectsFromOfficialGateway(
      [{ chain: 'ETHEREUM', address: null }],
      {
        env: {
          enabled: true,
          graphqlUrl: 'https://graphql.interface.gateway.uniswap.org/v1/graphql',
          origin: 'https://app.uniswap.org',
          timeoutMs: 18_000,
        },
      },
    )
    expect(result).toEqual(mockProjects)
    expect(post).toHaveBeenCalledTimes(2)
  })
})
