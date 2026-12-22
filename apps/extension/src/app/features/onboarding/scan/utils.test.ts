import {
  cryptoKeyToJWK,
  decryptMessage,
  getScantasticUrl,
  KEY_PARAMS,
} from 'src/app/features/onboarding/scan/utils'

const MNEMONIC =
  'abandon ability able about above absent absorb abstract absurd abuse access accident'

function toBase64(bytes: ArrayBuffer): string {
  return Buffer.from(bytes).toString('base64')
}

describe('Scantastic scan utils', () => {
  // Production key params (RSA-OAEP-SHA256, 4096-bit): generated once because real keygen is expensive.
  let keyPair: CryptoKeyPair

  beforeAll(async () => {
    keyPair = await window.crypto.subtle.generateKey(KEY_PARAMS, true, ['encrypt', 'decrypt'])
  }, 120_000)

  it('should encode the production QR deep-link contract', () => {
    const uri = getScantasticUrl({
      uuid: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
      publicKey: {
        alg: 'RSA-OAEP-256',
        kty: 'RSA',
        n: 'test-modulus',
        e: 'AQAB',
      },
      vendor: 'Google',
      model: 'Pixel 8',
      browser: 'Chrome',
    })

    expect(uri).toContain('uniswap://scantastic?')
    expect(uri).toContain('uuid=6ba7b810-9dad-41d1-80b4-00c04fd430c8')
    expect(uri).toContain('vendor=Google')
    expect(uri).toContain('model=Pixel%208')
    expect(uri).toContain('browser=Chrome')
    expect(uri).toContain('"alg":"RSA-OAEP-256"')
    expect(uri).toContain('"e":"AQAB"')
  })

  it('should export a public JWK the mobile app can import for RSA-OAEP-SHA256 encryption', async () => {
    const publicJwk = await cryptoKeyToJWK(keyPair.publicKey)

    expect(publicJwk.kty).toBe('RSA')
    expect(publicJwk.alg).toBe('RSA-OAEP-256')
    expect(publicJwk.e).toBe('AQAB')
    expect(typeof publicJwk.n).toBe('string')
  })

  it('should decrypt the mnemonic that mobile encrypted with the QR public key', async () => {
    // Mirrors the mobile side of the protocol: import the JWK from the QR code, encrypt, base64 the blob.
    const publicJwk = await cryptoKeyToJWK(keyPair.publicKey)
    const mobileEncryptionKey = await window.crypto.subtle.importKey(
      'jwk',
      publicJwk,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt'],
    )
    const ciphertext = await window.crypto.subtle.encrypt(
      { name: 'RSA-OAEP' },
      mobileEncryptionKey,
      new TextEncoder().encode(MNEMONIC),
    )

    await expect(decryptMessage(keyPair.privateKey, toBase64(ciphertext))).resolves.toBe(MNEMONIC)
  })

  it('should return an empty string when the blob was not encrypted for this session key', async () => {
    const foreignBlob = toBase64(new TextEncoder().encode('not-rsa-ciphertext').buffer)

    await expect(decryptMessage(keyPair.privateKey, foreignBlob)).resolves.toBe('')
  })
})
