/**
 * chainAddresses extension / alias chainIds — keep imports limited to chainAddresses only
 * (avoid validation.ts / chainInfo.types.ts → graphql client + winston open handles).
 *
 * Handle leaks: use `yarn test:open-handles`, not `--forceExit` (see run-backend-tests.mjs).
 */
import { describe, expect, it } from '@jest/globals'
import { Chain } from '../types/chain.js'
import {
  BACKEND_KNOWN_CHAIN_IDS,
  CHAIN_ID_DISPLAY_LABEL,
  CHAIN_TO_CHAIN_ID,
  getChainFromChainId,
  mapGraphqlChainToTradingApiChainId,
  mapTradingApiChainIdToGraphqlChain,
} from './chainAddresses.js'

describe('chainAddresses extension chains', () => {
  it('should map Linea (59144) to UNKNOWN_CHAIN for GraphQL', () => {
    expect(getChainFromChainId(59144)).toBe(Chain.UnknownChain)
    expect(mapTradingApiChainIdToGraphqlChain(59144)).toBe(Chain.UnknownChain)
  })

  it('should expose display label for extension chainId 59144 (Linea)', () => {
    expect(CHAIN_ID_DISPLAY_LABEL[59144]).toBe('Linea')
  })

  it('should include quote extension chainIds in BACKEND_KNOWN_CHAIN_IDS', () => {
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(59144)
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(4326)
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(4217)
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(501000101)
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(3)
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(4)
    expect(BACKEND_KNOWN_CHAIN_IDS).toContain(42)
  })

  it('should map Uniswap token list Solana id (501000101) to SOLANA', () => {
    expect(getChainFromChainId(501000101)).toBe(Chain.Solana)
  })

  it('should use canonical Solana chainId 101 for Chain → chainId mapping', () => {
    expect(CHAIN_TO_CHAIN_ID[Chain.Solana]).toBe(101)
    expect(mapGraphqlChainToTradingApiChainId(Chain.Solana)).toBe(101)
  })
})
