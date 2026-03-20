import {
  AES_GCM_PARAMS,
  ARGON2_PARAMS,
  decodeFromStorage,
  encodeForStorage,
  generateNewIV,
  generateNewSalt,
  getEncryptionKeyFromPassword,
  PBKDF2_PARAMS,
  type SecretPayload,
} from 'wallet/src/features/wallet/Keyring/crypto'

describe('encodeForStorage / decodeFromStorage', () => {
  it('should round-trip arbitrary ArrayBuffer as Base64', () => {
    const payload = new Uint8Array([0, 1, 255, 16, 32])
    const encoded = encodeForStorage(payload.buffer as ArrayBuffer)
    expect(encoded).toMatch(/^[A-Za-z0-9+/]*=*$/)
    const decoded = decodeFromStorage(encoded)
    expect(decoded).toEqual(new Uint8Array([0, 1, 255, 16, 32]))
  })

  it('should decode legacy comma-separated byte string', () => {
    const legacy = '1,2,3,255,0'
    const decoded = decodeFromStorage(legacy)
    expect(decoded).toEqual(new Uint8Array([1, 2, 3, 255, 0]))
  })

  it('should return empty Uint8Array for empty or whitespace string', () => {
    expect(decodeFromStorage('')).toEqual(new Uint8Array(0))
    expect(decodeFromStorage('   ')).toEqual(new Uint8Array(0))
  })

  it('should prefer Base64 when string looks like Base64 (no commas)', () => {
    const payload = new Uint8Array([97, 98, 99]) // "abc"
    const encoded = encodeForStorage(payload.buffer as ArrayBuffer)
    expect(decodeFromStorage(encoded)).toEqual(payload)
  })
})

describe('getEncryptionKeyFromPassword', () => {
  const saltBytes = new Uint8Array(16).fill(1)
  const saltEncoded = encodeForStorage(saltBytes.buffer as ArrayBuffer)

  it('should derive key with Argon2 when payload has argon2 params', async () => {
    const payload: SecretPayload = {
      name: ARGON2_PARAMS.name,
      iterations: 0,
      hash: '',
      salt: saltEncoded,
      iv: encodeForStorage(new Uint8Array(12).buffer as ArrayBuffer),
      argon2: { m: 1024, t: 2, p: 1 },
    }
    const key = await getEncryptionKeyFromPassword('test-password', payload)
    expect(key).toBeDefined()
    expect(key.type).toBe('secret')
    expect(key.algorithm).toEqual(AES_GCM_PARAMS)
  })

  it('should derive key with PBKDF2 when payload has no argon2 (legacy)', async () => {
    const payload: SecretPayload = {
      name: PBKDF2_PARAMS.name,
      iterations: PBKDF2_PARAMS.iterations,
      hash: PBKDF2_PARAMS.hash,
      salt: saltEncoded,
      iv: encodeForStorage(new Uint8Array(12).buffer as ArrayBuffer),
    }
    const key = await getEncryptionKeyFromPassword('test-password', payload)
    expect(key).toBeDefined()
    expect(key.type).toBe('secret')
    expect(key.algorithm).toEqual(AES_GCM_PARAMS)
  })

  it('should produce different keys for different passwords (Argon2)', async () => {
    const payload: SecretPayload = {
      name: ARGON2_PARAMS.name,
      iterations: 0,
      hash: '',
      salt: saltEncoded,
      iv: encodeForStorage(new Uint8Array(12).buffer as ArrayBuffer),
      argon2: { m: 1024, t: 2, p: 1 },
    }
    const key1 = await getEncryptionKeyFromPassword('password-a', payload)
    const key2 = await getEncryptionKeyFromPassword('password-b', payload)
    const raw1 = await crypto.subtle.exportKey('raw', key1)
    const raw2 = await crypto.subtle.exportKey('raw', key2)
    expect(new Uint8Array(raw1)).not.toEqual(new Uint8Array(raw2))
  })
})

describe('generateNewSalt / generateNewIV', () => {
  it('should generate 16-byte salt', () => {
    const salt = generateNewSalt()
    expect(salt.length).toBe(16)
  })

  it('should generate 12-byte IV', () => {
    const iv = generateNewIV()
    expect(iv.length).toBe(12)
  })
})
