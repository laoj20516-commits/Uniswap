/**
 * contractService 边界：normalizeFromContractInput 对 null/undefined 不抛错（与 runtime-hardening 一致）。
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => { toEqual: (expected: unknown) => void }

import { Chain } from '../../types/chain.js'
import { normalizeFromContractInput, resolveContractChain } from './contractService.js'

describe('normalizeFromContractInput', () => {
  it('should return deterministic shape when input is null or undefined', () => {
    const a = normalizeFromContractInput(null as unknown as undefined)
    const b = normalizeFromContractInput(undefined)
    expect(a).toEqual(b)
    expect(a.chain).toEqual(Chain.Ethereum)
  })
})

describe('resolveContractChain', () => {
  it('should resolve numeric chainId strings to GraphQL Chain enum', () => {
    expect(resolveContractChain('42220', 'Token.chain')).toEqual(Chain.Celo)
  })

  it('should resolve chainId number and digit string to GraphQL Chain enum', () => {
    expect(resolveContractChain(1, 'Token.chain')).toEqual(Chain.Ethereum)
    expect(resolveContractChain('1', 'Token.chain')).toEqual(Chain.Ethereum)
  })

  it('should map SDK-only chain names to UNKNOWN_CHAIN', () => {
    expect(resolveContractChain('MONAD', 'Token.chain')).toEqual(Chain.Monad)
    expect(resolveContractChain('MEGAETH', 'Token.chain')).toEqual(Chain.UnknownChain)
  })
})
