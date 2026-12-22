import { getAddress, toHex, type Address } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { describe, expect, it } from 'vitest'
import { AMBIRE_ACCOUNT_7702_SEPOLIA } from '../src/level3/eoa7702/ambireAccount7702.js'
import { parseEoa7702Authorization, verifyEoa7702Authorization } from '../src/level3/eoa7702/authorization.js'

const SEPOLIA = 11155111
const owner = privateKeyToAccount(generatePrivateKey())
const stranger = privateKeyToAccount(generatePrivateKey())
const OTHER_IMPLEMENTATION = getAddress('0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B')

/** The wire shape Ambire's `get7702Sig` produces: hex quantities plus both `v` and `yParity`. */
async function ambireTuple(
  signer = owner,
  overrides: { address?: Address; chainId?: number; nonce?: number } = {},
): Promise<Record<string, string>> {
  const signed = await signer.signAuthorization({
    address: overrides.address ?? AMBIRE_ACCOUNT_7702_SEPOLIA,
    chainId: overrides.chainId ?? SEPOLIA,
    nonce: overrides.nonce ?? 0,
  })
  const yParity = signed.yParity ?? 0
  return {
    address: signed.address,
    chainId: toHex(signed.chainId),
    nonce: toHex(signed.nonce),
    r: signed.r,
    s: signed.s,
    v: toHex(yParity + 27),
    yParity: toHex(yParity),
  }
}

async function check(tuple: Record<string, string>, pendingNonce = 0) {
  const parsed = parseEoa7702Authorization(tuple)
  if (!parsed.ok) throw new Error(parsed.code)
  return verifyEoa7702Authorization({
    authorization: parsed.authorization,
    sender: owner.address,
    implementation: AMBIRE_ACCOUNT_7702_SEPOLIA,
    chainId: SEPOLIA,
    pendingNonce,
  })
}

describe('parseEoa7702Authorization', () => {
  it('parses the tuple Ambire sends', async () => {
    const parsed = parseEoa7702Authorization(await ambireTuple())
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.authorization.address).toBe(AMBIRE_ACCOUNT_7702_SEPOLIA)
      expect(parsed.authorization.chainId).toBe(SEPOLIA)
      expect(parsed.authorization.nonce).toBe(0)
    }
  })

  it.each<[string, (tuple: Record<string, string>) => unknown]>([
    ['a malformed address', (t) => ({ ...t, address: '0x1234' })],
    ['a non-hex chainId', (t) => ({ ...t, chainId: 'sepolia' })],
    ['a nonce above the safe integer range', (t) => ({ ...t, nonce: '0xffffffffffffffffff' })],
    ['an r longer than 32 bytes', (t) => ({ ...t, r: `0x${'11'.repeat(33)}` })],
    ['yParity 2', (t) => ({ ...t, yParity: '0x2' })],
    ['a v that disagrees with yParity', (t) => ({ ...t, v: t.yParity === '0x0' ? '0x1c' : '0x1b' })],
    ['a missing s', ({ s: _s, ...rest }) => rest],
    ['an array', () => []],
    ['null', () => null],
  ])('refuses %s', async (_name, mutate) => {
    expect(parseEoa7702Authorization(mutate(await ambireTuple()))).toEqual({ ok: false, code: 'AUTH_MALFORMED' })
  })
})

describe('verifyEoa7702Authorization', () => {
  it('accepts an authorization signed by the sender for the Ambire implementation on Sepolia', async () => {
    expect(await check(await ambireTuple())).toEqual({ ok: true })
  })

  it('accepts the current pending nonce of the sender', async () => {
    expect(await check(await ambireTuple(owner, { nonce: 5 }), 5)).toEqual({ ok: true })
  })

  it('refuses another implementation even when the sender signed it', async () => {
    expect(await check(await ambireTuple(owner, { address: OTHER_IMPLEMENTATION }))).toEqual({
      ok: false,
      code: 'AUTH_IMPLEMENTATION_MISMATCH',
    })
  })

  it('refuses a chain-agnostic authorization (chainId 0)', async () => {
    expect(await check(await ambireTuple(owner, { chainId: 0 }))).toEqual({ ok: false, code: 'AUTH_CHAIN_UNIVERSAL' })
  })

  it('refuses an authorization for another chain', async () => {
    expect(await check(await ambireTuple(owner, { chainId: 1 }))).toEqual({ ok: false, code: 'AUTH_CHAIN_MISMATCH' })
  })

  it('refuses a nonce other than the pending one', async () => {
    expect(await check(await ambireTuple(owner, { nonce: 0 }), 1)).toEqual({ ok: false, code: 'AUTH_NONCE_MISMATCH' })
  })

  it('refuses a tuple signed by someone else', async () => {
    expect(await check(await ambireTuple(stranger))).toEqual({ ok: false, code: 'AUTH_SIGNER_MISMATCH' })
  })

  it('refuses a tuple whose signed fields were changed after signing', async () => {
    const tuple = await ambireTuple(owner, { nonce: 3 })
    expect(await check({ ...tuple, nonce: toHex(4) }, 4)).toEqual({ ok: false, code: 'AUTH_SIGNER_MISMATCH' })
  })
})
