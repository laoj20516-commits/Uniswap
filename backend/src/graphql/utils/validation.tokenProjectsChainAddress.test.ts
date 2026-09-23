import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import {
  filterTokenProjectsWithValidChainAddress,
  isTokenAddressValidForChain,
  isValidTokenProjectNestedToken,
  looksLikeCorruptedBase64ContractRef,
  resolveGraphqlChainFromTokenFields,
} from './validation.js'

describe('resolveGraphqlChainFromTokenFields', () => {
  it('should map numeric chainId stored in chain field to Chain enum', () => {
    expect(resolveGraphqlChainFromTokenFields(1)).toBe(Chain.Ethereum)
    expect(resolveGraphqlChainFromTokenFields('1')).toBe(Chain.Ethereum)
  })

  it('should keep valid Chain enum strings', () => {
    expect(resolveGraphqlChainFromTokenFields('ETHEREUM')).toBe(Chain.Ethereum)
  })

  it('should return null for unknown numeric chain ids', () => {
    expect(resolveGraphqlChainFromTokenFields(999999)).toBeNull()
  })

  it('should map legacy MONAD_TESTNET label to UnknownChain (sdk-core 10143)', () => {
    expect(resolveGraphqlChainFromTokenFields('MONAD_TESTNET')).toBe(Chain.UnknownChain)
    expect(resolveGraphqlChainFromTokenFields('monad_testnet')).toBe(Chain.UnknownChain)
  })

  it('should keep GraphQL Monad mainnet enum', () => {
    expect(resolveGraphqlChainFromTokenFields('MONAD')).toBe(Chain.Monad)
    expect(resolveGraphqlChainFromTokenFields(143)).toBe(Chain.Monad)
  })
})

describe('isTokenAddressValidForChain', () => {
  it('should reject Solana Base58 on Ethereum', () => {
    expect(
      isTokenAddressValidForChain(Chain.Ethereum, '5xzw2lktyrfvfiskj78ampackrjpcycif1whuspduvqq'),
    ).toBe(false)
  })

  it('should accept EVM address on Ethereum', () => {
    expect(
      isTokenAddressValidForChain(Chain.Ethereum, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    ).toBe(true)
  })

  it('should accept valid Solana Base58 on Solana', () => {
    expect(
      isTokenAddressValidForChain(Chain.Solana, 'EPjFWdd5AufqSSqeM2q8j6S1hF5GkR4p6P4wLhM7PthU'),
    ).toBe(true)
  })
})

describe('filterTokenProjectsWithValidChainAddress', () => {
  it('should drop cross-chain address mismatches from tokenProjects', () => {
    const projects = filterTokenProjectsWithValidChainAddress([
      {
        id: 'p1',
        tokens: [
          {
            chain: 'ETHEREUM',
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          },
          {
            chain: 'ETHEREUM',
            address: '5xzw2lktyrfvfiskj78ampackrjpcycif1whuspduvqq',
          },
        ],
      },
    ])

    expect(projects[0]?.tokens).toHaveLength(1)
    expect(projects[0]?.tokens?.[0]?.address).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('should keep official native tokens with null address and NATIVE standard', () => {
    const projects = filterTokenProjectsWithValidChainAddress([
      {
        id: 'eth',
        tokens: [
          {
            chain: 'ETHEREUM',
            address: null,
            standard: 'NATIVE',
            symbol: 'ETH',
          },
        ],
      },
    ])

    expect(projects[0]?.tokens).toHaveLength(1)
    expect(projects[0]?.tokens?.[0]?.standard).toBe('NATIVE')
  })
})

describe('isValidTokenProjectNestedToken / corrupted base64 refs', () => {
  it('should reject corrupt base64 contract refs', () => {
    expect(looksLikeCorruptedBase64ContractRef('vg9rzw46teloruffbnvsba==')).toBe(true)
    expect(isValidTokenProjectNestedToken('ETHEREUM', 'vg9rzw46teloruffbnvsba==')).toBe(false)
  })

  it('should accept Solana USDC mint on Solana chain', () => {
    expect(
      isValidTokenProjectNestedToken('SOLANA', 'EPjFWdd5AufqSSqeM2q8j6S1hF5GkR4p6P4wLhM7PthU'),
    ).toBe(true)
  })

  it('should accept nested token when chain is numeric chainId 1', () => {
    expect(isValidTokenProjectNestedToken('1', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(
      true,
    )
  })
})
