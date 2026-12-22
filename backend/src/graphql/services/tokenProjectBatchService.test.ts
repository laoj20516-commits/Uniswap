/**
 * tokenProjectBatchService — local-first project resolution (no upstream in USE_LOCAL_ONLY).
 */

import { describe, expect, it } from '@jest/globals'
import { loadRepoEnvDefaultsOnce } from '../../config/loadRepoEnvDefaults.js'

loadRepoEnvDefaultsOnce()

import { Chain } from '../../types/graphql.js'
import { batchQueryTokenProjects } from './tokenProjectBatchService.js'
import { shouldForwardTokenProjectsToOfficialGateway } from './upstreamTokenProjectsGateway.js'

describe('tokenProjectBatchService local-first', () => {
  it('should resolve USDC project from local data without upstream gateway', async () => {
    const previousLocalOnly = process.env.USE_LOCAL_ONLY
    const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'

    try {
      expect(shouldForwardTokenProjectsToOfficialGateway()).toBe(false)

      const [result] = await batchQueryTokenProjects([
        {
          chain: Chain.Ethereum,
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          symbol: 'USDC',
        },
      ])

      expect(result).toBeDefined()
      expect(result?.project).toBeDefined()
      expect(result?.project?.id).toBeDefined()
      expect(String(result?.project?.logoUrl ?? result?.project?.logo?.url ?? '')).toMatch(
        /^https?:\/\//,
      )
    } finally {
      if (previousLocalOnly === undefined) {
        delete process.env.USE_LOCAL_ONLY
      } else {
        process.env.USE_LOCAL_ONLY = previousLocalOnly
      }
      if (previousUpstream === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
      }
    }
  })

  it('should coalesce concurrent batchQueryTokenProjects for the same token', async () => {
    const previousLocalOnly = process.env.USE_LOCAL_ONLY
    const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'

    const input = {
      chain: Chain.Ethereum,
      address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      symbol: 'USDT',
    }

    try {
      const start = Date.now()
      const results = await Promise.all([
        batchQueryTokenProjects([input]),
        batchQueryTokenProjects([input]),
        batchQueryTokenProjects([input]),
      ])
      const elapsed = Date.now() - start

      expect(results.length).toBe(3)
      expect(results.every((r) => r[0]?.project?.id)).toBe(true)
      // Local path should finish quickly (not 3× upstream timeout).
      expect(elapsed).toBeLessThan(15_000)
    } finally {
      if (previousLocalOnly === undefined) {
        delete process.env.USE_LOCAL_ONLY
      } else {
        process.env.USE_LOCAL_ONLY = previousLocalOnly
      }
      if (previousUpstream === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
      }
    }
  })
})
