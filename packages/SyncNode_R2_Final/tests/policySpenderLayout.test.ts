import { existsSync, readFileSync } from 'node:fs'
import { getAddress, keccak256, numberToHex, type Hex } from 'viem'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS,
  LEVEL3_POLICY_SPENDER_RUNTIME_BYTES,
  LEVEL3_POLICY_SPENDER_TEMPLATE_HASH,
  level3PolicySpenderDomainSeparator,
  verifyLevel3PolicySpenderCode,
} from '../src/level3/eoa7702/policySpenderLayout.js'

/** Sepolia v2 spender of the test EOA, as read from chain (block 11963049). */
const V2_CODE = `0x${readFileSync(new URL('./fixtures/level3PolicySpender.v2.runtime.hex', import.meta.url), 'utf8').trim().replace(/^0x/, '')}` as Hex
const V2 = {
  policyHash: '0x43fa8e07229a5c275c5efa5a4cd02d9ede1017bf7fa83a75df6fc1ec2e490b73' as Hex,
  chainId: 11_155_111,
  spender: getAddress('0xD2FB33fEFF42f2802D9f9841F30199a9443Ade29'),
}
const V2_CODE_HASH = '0x451b598df3825e10806cb407d7ddc378f7bd8b30d5766aa4ded803018a6799b6'

function writeAt(code: Hex, offset: number, word: string): Hex {
  const body = code.slice(2)
  return `0x${body.slice(0, offset * 2)}${word}${body.slice(offset * 2 + word.length)}`
}

describe('verifyLevel3PolicySpenderCode', () => {
  it('should accept the deployed v2 spender and return its full runtime codehash', () => {
    const result = verifyLevel3PolicySpenderCode(V2_CODE, V2)
    expect(result).toEqual({ ok: true, codeHash: V2_CODE_HASH, templateHash: LEVEL3_POLICY_SPENDER_TEMPLATE_HASH })
  })

  it('should report every POLICY_HASH offset when the expected policy hash differs', () => {
    const result = verifyLevel3PolicySpenderCode(V2_CODE, { ...V2, policyHash: keccak256('0x01') })
    expect(result).toEqual({
      ok: false,
      errors: LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS.POLICY_HASH.map((offset) => `SPENDER_IMMUTABLE_MISMATCH:POLICY_HASH@${offset}`),
    })
  })

  it('should refuse code whose domain separator belongs to another address', () => {
    const result = verifyLevel3PolicySpenderCode(V2_CODE, { ...V2, spender: getAddress('0x6666666666666666666666666666666666666666') })
    expect(result).toEqual({ ok: false, errors: ['SPENDER_IMMUTABLE_MISMATCH:_CACHED_DOMAIN_SEPARATOR@1188'] })
  })

  it('should refuse code compiled for another chain id', () => {
    const result = verifyLevel3PolicySpenderCode(V2_CODE, { ...V2, chainId: 1 })
    expect(result).toEqual({
      ok: false,
      errors: ['SPENDER_IMMUTABLE_MISMATCH:_CACHED_CHAIN_ID@976', 'SPENDER_IMMUTABLE_MISMATCH:_CACHED_DOMAIN_SEPARATOR@1188'],
    })
  })

  it('should check the value at each offset on its own when only one POLICY_HASH copy is altered', () => {
    const result = verifyLevel3PolicySpenderCode(writeAt(V2_CODE, 2813, 'ff'.repeat(32)), V2)
    expect(result).toEqual({ ok: false, errors: ['SPENDER_IMMUTABLE_MISMATCH:POLICY_HASH@2813'] })
  })

  it('should refuse a changed byte outside the immutable offsets', () => {
    const result = verifyLevel3PolicySpenderCode(writeAt(V2_CODE, 100, V2_CODE.slice(202, 204) === '00' ? '01' : '00'), V2)
    expect(result).toEqual({ ok: false, errors: ['SPENDER_CODE_TEMPLATE_MISMATCH'] })
  })

  it('should refuse an extra copy of an immutable value written outside the compiled offsets', () => {
    const result = verifyLevel3PolicySpenderCode(writeAt(V2_CODE, 4000, V2.policyHash.slice(2)), V2)
    expect(result).toEqual({ ok: false, errors: ['SPENDER_CODE_TEMPLATE_MISMATCH'] })
  })

  it.each<[string, Hex | undefined, string]>([
    ['missing code', undefined, 'SPENDER_NOT_DEPLOYED'],
    ['empty code', '0x', 'SPENDER_NOT_DEPLOYED'],
    ['code one byte longer', `${V2_CODE}00`, 'SPENDER_CODE_LENGTH_MISMATCH'],
    ['code one byte shorter', V2_CODE.slice(0, -2) as Hex, 'SPENDER_CODE_LENGTH_MISMATCH'],
  ])('should refuse %s', (_name, code, error) => {
    expect(verifyLevel3PolicySpenderCode(code, V2)).toEqual({ ok: false, errors: [error] })
  })

  it('should bind the domain separator to name, version, chain and address', () => {
    expect(level3PolicySpenderDomainSeparator(V2.chainId, V2.spender)).toBe('0xd4f54bbd751c210f1cef0b751efac34a8eb23210e4e061a9c30b2f3bb3d62012')
    expect(V2_CODE.slice(2 + 976 * 2, 2 + 976 * 2 + 64)).toBe(numberToHex(V2.chainId, { size: 32 }).slice(2))
  })
})

const ARTIFACT = new URL('../out/Level3PolicySpender.sol/Level3PolicySpender.json', import.meta.url)
const artifactSchema = z.object({
  deployedBytecode: z.object({
    object: z.string(),
    immutableReferences: z.record(z.string(), z.array(z.object({ start: z.number(), length: z.number() }))),
  }),
  ast: z.unknown().optional(),
})

function immutableNames(node: unknown, names: Map<string, string> = new Map()): Map<string, string> {
  if (Array.isArray(node)) for (const child of node) immutableNames(child, names)
  else if (typeof node === 'object' && node !== null) {
    const record: Record<string, unknown> = { ...node }
    if (record.nodeType === 'VariableDeclaration' && record.mutability === 'immutable' && typeof record.name === 'string')
      names.set(String(record.id), record.name)
    for (const value of Object.values(record)) immutableNames(value, names)
  }
  return names
}

describe.skipIf(!existsSync(ARTIFACT))('Level3PolicySpender layout constants against the forge artifact', () => {
  it('should match the compiler immutable references, runtime length and zeroed template hash', () => {
    const artifact = artifactSchema.parse(JSON.parse(readFileSync(ARTIFACT, 'utf8')))
    const names = immutableNames(artifact.ast)
    const references = Object.fromEntries(
      Object.entries(artifact.deployedBytecode.immutableReferences).map(([id, refs]) => {
        expect(refs.every((ref) => ref.length === 32)).toBe(true)
        return [names.get(id) ?? id, refs.map((ref) => ref.start)]
      }),
    )
    expect(references).toEqual(LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS)
    const body = artifact.deployedBytecode.object.replace(/^0x/, '').toLowerCase()
    expect(body.length).toBe(LEVEL3_POLICY_SPENDER_RUNTIME_BYTES * 2)
    expect(keccak256(`0x${body}`)).toBe(LEVEL3_POLICY_SPENDER_TEMPLATE_HASH)
  })
})
