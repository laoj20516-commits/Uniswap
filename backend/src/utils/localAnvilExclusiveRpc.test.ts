import { afterEach, describe, expect, it } from '@jest/globals'
import {
  buildExclusiveUnprobedChainJsonRpcResult,
  isLoopbackRpcUrl,
  shouldProbeRpcInLocalAnvilExclusiveMode,
} from './localAnvilExclusiveRpc.js'

describe('localAnvilExclusiveRpc', () => {
  const envKeys = [
    'REACT_APP_LOCAL_ANVIL_FORK',
    'RPC_LOCAL_NODE_EXCLUSIVE',
    'RPC_LOCAL_NODE_URL',
    'REACT_APP_LOCAL_ANVIL_RPC_8453',
  ] as const
  const envSnapshot: Partial<Record<(typeof envKeys)[number], string | undefined>> = {}

  afterEach(() => {
    for (const key of envKeys) {
      if (!(key in envSnapshot)) {
        continue
      }
      const value = envSnapshot[key]
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
      delete envSnapshot[key]
    }
  })

  function setEnv(key: (typeof envKeys)[number], value: string | undefined): void {
    if (!(key in envSnapshot)) {
      envSnapshot[key] = process.env[key]
    }
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  it('should recognize loopback RPC hosts', () => {
    expect(isLoopbackRpcUrl('http://127.0.0.1:8545')).toBe(true)
    expect(isLoopbackRpcUrl('http://localhost:8545')).toBe(true)
    expect(isLoopbackRpcUrl('https://eth-mainnet.g.alchemy.com/v2/x')).toBe(false)
  })

  it('should always probe when not in exclusive Anvil mode', () => {
    setEnv('REACT_APP_LOCAL_ANVIL_FORK', undefined)
    setEnv('RPC_LOCAL_NODE_EXCLUSIVE', undefined)
    expect(shouldProbeRpcInLocalAnvilExclusiveMode(8453)).toBe(true)
  })

  it('should probe mainnet and skip Base in exclusive Anvil mode with mainnet local node', () => {
    setEnv('REACT_APP_LOCAL_ANVIL_FORK', 'true')
    setEnv('RPC_LOCAL_NODE_EXCLUSIVE', '1')
    setEnv('RPC_LOCAL_NODE_URL', 'http://127.0.0.1:8545')
    // Match start-backend-e2e: empty clears .env.defaults Base :8546 pin → live Base RPC (not loopback).
    setEnv('REACT_APP_LOCAL_ANVIL_RPC_8453', '')
    expect(shouldProbeRpcInLocalAnvilExclusiveMode(1)).toBe(true)
    expect(shouldProbeRpcInLocalAnvilExclusiveMode(8453)).toBe(false)
  })

  it('should synthesize empty wallet reads for unprobed exclusive chains', () => {
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_getBalance', 8453)).toBe('0x0')
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_getTransactionCount', 43114)).toBe('0x0')
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_chainId', 8453)).toBe('0x2105')
    expect(buildExclusiveUnprobedChainJsonRpcResult('net_version', 43114)).toBe('43114')
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_blockNumber', 8453)).toBe(null)
  })

  it('should not synthesize eth_getCode/eth_call so Permit2 remotes stay production-parity', () => {
    // Avalanche / Polygon / etc. have no local Anvil pin but production Permit2 bytecode exists.
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_getCode', 43114)).toBe(null)
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_call', 43114)).toBe(null)
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_getCode', 137)).toBe(null)
    expect(buildExclusiveUnprobedChainJsonRpcResult('eth_call', 324)).toBe(null)
  })
})
