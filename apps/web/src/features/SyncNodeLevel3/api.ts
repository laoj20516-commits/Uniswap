import api from 'utils/api'
import { getAddress, type Address } from 'viem'

const BASE = '/api/syncnode/level3'

export type Level3WalletSupport = 'supported' | 'unsupported' | 'unknown'

export interface Level3Config {
  enabled: boolean
  chainId?: number
  level3WalletSupport: Level3WalletSupport
  phase0AllowlistEmpty: boolean
  message?: string
  reason?: string
}

export interface Level3Capabilities {
  owner: Address
  executionAccount: Address
  chainId: number
  support: Level3WalletSupport
  delegateImplementation: Address | null
  entryPoint: Address | null
  needsDelegationSetup: boolean
  reason: string | null
}

export class Level3UnsupportedError extends Error {
  readonly code = 'LEVEL3_WALLET_UNSUPPORTED'
  constructor(message: string) {
    super(message)
    this.name = 'Level3UnsupportedError'
  }
}

export async function getLevel3Config(): Promise<Level3Config> {
  return (await api.get(`${BASE}/config`)).data as Level3Config
}

export async function probeLevel3Capabilities(input: {
  owner: Address
  chainId: number
}): Promise<Level3Capabilities> {
  const body = (
    await api.post(`${BASE}/capabilities`, {
      owner: getAddress(input.owner),
      chainId: input.chainId,
    })
  ).data as Level3Capabilities
  return {
    ...body,
    owner: getAddress(body.owner),
    executionAccount: getAddress(body.executionAccount),
  }
}

/** Issues a Level 3 plan. Until Phase 0, the server returns 422 LEVEL3_WALLET_UNSUPPORTED. */
export async function createLevel3Plan(input: { owner: Address; chainId: number }): Promise<never> {
  try {
    await api.post(`${BASE}/plan`, {
      owner: getAddress(input.owner),
      chainId: input.chainId,
    })
  } catch (error: unknown) {
    const message =
      error && typeof error === 'object' && 'response' in error
        ? String(
            (error as { response?: { data?: { message?: string } } }).response?.data?.message ??
              'Level 3 wallet unsupported',
          )
        : 'Level 3 wallet unsupported'
    throw new Level3UnsupportedError(message)
  }
  throw new Level3UnsupportedError('Level 3 plan unavailable')
}
