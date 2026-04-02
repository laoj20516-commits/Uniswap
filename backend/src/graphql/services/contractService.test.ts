/**
 * contractService 边界：normalizeFromContractInput 对 null/undefined 不抛错（与 runtime-hardening 一致）。
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => { toEqual: (expected: unknown) => void }

import { normalizeFromContractInput } from './contractService.js'
import { Chain } from '../../types/chain.js'

describe('normalizeFromContractInput', () => {
  it('should return deterministic shape when input is null or undefined', () => {
    const a = normalizeFromContractInput(null as unknown as undefined)
    const b = normalizeFromContractInput(undefined)
    expect(a).toEqual(b)
    expect(a.chain).toEqual(Chain.Ethereum)
  })
})
