/**
 * sorJsonRpcProviderEnv：与 smart-order-router ID_TO_PROVIDER 键名对齐
 */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (e: unknown) => void }

import { ChainId } from '../types/tradingApi.js'
import { CHAIN_ID_TO_SOR_JSON_RPC_ENV, getTrimmedSorStyleJsonRpcProviderUrl } from './sorJsonRpcProviderEnv.js'

describe('sorJsonRpcProviderEnv', () => {
  it('should map Polygon to JSON_RPC_PROVIDER_POLYGON', () => {
    expect(CHAIN_ID_TO_SOR_JSON_RPC_ENV[ChainId._137]).toBe('JSON_RPC_PROVIDER_POLYGON')
  })

  it('should read URL when env is set', () => {
    const key = CHAIN_ID_TO_SOR_JSON_RPC_ENV[ChainId._137]!
    const prev = process.env[key]
    process.env[key] = 'https://polygon-jsonrpc.example/rpc'
    try {
      expect(getTrimmedSorStyleJsonRpcProviderUrl(137)).toBe('https://polygon-jsonrpc.example/rpc')
    } finally {
      if (prev !== undefined) {process.env[key] = prev}
      else {delete process.env[key]}
    }
  })

  it('should return null when env missing', () => {
    const key = CHAIN_ID_TO_SOR_JSON_RPC_ENV[ChainId._137]!
    const prev = process.env[key]
    delete process.env[key]
    try {
      expect(getTrimmedSorStyleJsonRpcProviderUrl(137)).toBe(null)
    } finally {
      if (prev !== undefined) {process.env[key] = prev}
    }
  })
})
