/**
 * queryTokenProjects production path: official gateway upstream (axios mocked with committed fixture).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import axios from 'axios'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { Chain } from '../../types/graphql.js'
import { queryTokenProjects } from './tokenProjectsService.js'

const FIXTURE_PATH = path.join(
  process.cwd(),
  'scripts/fixtures/generated/TokenProjects.mainnet-quick.json',
)

type FixtureToken = {
  id: string
  chain: string
  address?: string | null
  symbol?: string | null
  standard?: string | null
}

type FixtureProject = {
  id: string
  logo?: { id: string; url: string } | null
  tokens?: FixtureToken[]
}

type FixtureFile = {
  data: FixtureProject[]
}

function loadOfficialFixture(): FixtureProject[] {
  const raw = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as FixtureFile
  return raw.data
}

function pickProjectsForContracts(
  projects: FixtureProject[],
  contracts: Array<{ chain: string; address?: string | null }>,
): FixtureProject[] {
  return contracts.map((contract) => {
    const chain = contract.chain
    const addr = (contract.address ?? '').trim().toLowerCase()
    const isNative = !addr || addr === DEFAULT_NATIVE_ADDRESS.toLowerCase() || addr === 'native'
    const match = projects.find((project) =>
      project.tokens?.some((token) => {
        if (token.chain !== chain) {
          return false
        }
        if (isNative) {
          return token.standard === 'NATIVE' || token.address == null
        }
        return (token.address ?? '').toLowerCase() === addr
      }),
    )
    if (!match) {
      throw new Error(`fixture missing project for ${chain}:${contract.address ?? 'null'}`)
    }
    return match
  })
}

const MAINNET_UPSTREAM_CONTRACTS = [
  { chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS },
  { chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
  { chain: Chain.Ethereum, address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
]

describe('queryTokenProjects upstream path (mock official gateway fixture)', () => {
  const officialProjects = loadOfficialFixture()
  let postSpy: ReturnType<typeof jest.spyOn>
  const savedEnv: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const key of [
      'USE_LOCAL_ONLY',
      'TOKEN_PROJECTS_UPSTREAM_ENABLED',
      'LOCAL_DATA_TIER',
    ] as const) {
      savedEnv[key] = process.env[key]
    }
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'true'
    process.env.LOCAL_DATA_TIER = 'C'

    postSpy = jest.spyOn(axios, 'post').mockImplementation(async (_url, body) => {
      const variables = (
        body as { variables?: { contracts?: Array<{ chain: string; address?: string | null }> } }
      )?.variables
      const contracts = variables?.contracts ?? []
      const tokenProjects = pickProjectsForContracts(officialProjects, contracts)
      return {
        status: 200,
        data: { data: { tokenProjects } },
      }
    })
  })

  afterEach(() => {
    postSpy.mockRestore()
    for (const key of [
      'USE_LOCAL_ONLY',
      'TOKEN_PROJECTS_UPSTREAM_ENABLED',
      'LOCAL_DATA_TIER',
    ] as const) {
      if (savedEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = savedEnv[key]
      }
    }
  })

  it('should return official gateway projects (base64 ids, native ETH) via upstream branch', async () => {
    const projects = await queryTokenProjects(MAINNET_UPSTREAM_CONTRACTS, { enableCache: false })

    expect(postSpy).toHaveBeenCalled()
    expect(projects.length).toBe(MAINNET_UPSTREAM_CONTRACTS.length)

    const ethProject = projects[0]
    expect(ethProject?.id).toMatch(/^VG9rZW5/)
    const ethToken = ethProject?.tokens?.find(
      (t) => t?.chain === Chain.Ethereum && t?.standard === 'NATIVE',
    )
    expect(ethToken?.symbol).toBe('ETH')
    expect(ethToken?.address).toBeNull()

    const usdcProject = projects[1]
    expect(usdcProject?.id).toMatch(/^VG9rZW5/)
    const usdcToken = usdcProject?.tokens?.find(
      (t) => t?.chain === Chain.Ethereum && t?.symbol === 'USDC',
    )
    expect(usdcToken?.address?.toLowerCase()).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(usdcProject?.logo?.url).toContain('coingecko.com')

    const wethProject = projects[2]
    const wethToken = wethProject?.tokens?.find(
      (t) => t?.chain === Chain.Ethereum && t?.symbol === 'WETH',
    )
    expect(wethToken?.address?.toLowerCase()).toBe('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')
  })
})
