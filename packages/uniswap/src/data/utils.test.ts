import { recoverMessageAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { OBJECT_TO_QUERY_STRING_PARITY_CASES } from 'uniswap/src/data/objectToQueryString.parity'
import { objectToQueryString } from 'uniswap/src/data/objectToQueryString'
import {
  createSignedRequestBody,
  createSignedRequestParams,
} from 'uniswap/src/data/utils'

/** Foundry Anvil #0 — public test key (matches backend unitagsLocal tests). */
const ANVIL_0 =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as const

describe('objectToQueryString (production Uniswap AuthData encoding)', () => {
  it.each(OBJECT_TO_QUERY_STRING_PARITY_CASES)(
    'should match parity vector: $name',
    ({ input, expected }) => {
      expect(objectToQueryString(input)).toBe(expected)
    },
  )

  it('should match encodeURIComponent ToString for number timestamps', () => {
    expect(encodeURIComponent(100)).toBe('100')
    expect(objectToQueryString({ 'x-uni-timestamp': 100 })).toBe('x-uni-timestamp=100')
  })
})

describe('createSignedRequest* (production AuthData)', () => {
  const account = privateKeyToAccount(ANVIL_0)

  it('should sign JSON body for claim-style POSTs', async () => {
    const { requestBody, signature } = await createSignedRequestBody({
      data: { username: 'alice', deviceId: 'd1', metadata: {} },
      address: account.address,
      signMessage: (message) => account.signMessage({ message }),
    })
    expect(requestBody['x-uni-address']).toBe(account.address)
    expect(typeof requestBody['x-uni-timestamp']).toBe('number')
    expect(signature).toMatch(/^0x[0-9a-fA-F]+$/)
  })

  it('should sign sorted query string for avatar-upload GET', async () => {
    const { requestParams, signature } = await createSignedRequestParams({
      data: { username: 'alice' },
      address: account.address,
      signMessage: (message) => account.signMessage({ message }),
    })
    expect(signature).toMatch(/^0x[0-9a-fA-F]+$/)
    const message = objectToQueryString(requestParams)
    expect(message.startsWith('username=alice&')).toBe(true)
    expect(message).toContain(`x-uni-address=${encodeURIComponent(account.address)}`)
    // Recoverable: signature is over objectToQueryString(requestParams), not JSON.
    const recovered = await recoverMessageAddress({
      message,
      signature: signature as `0x${string}`,
    })
    expect(recovered.toLowerCase()).toBe(account.address.toLowerCase())
  })
})
