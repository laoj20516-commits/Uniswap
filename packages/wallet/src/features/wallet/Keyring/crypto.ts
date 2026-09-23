import { argon2id } from '@noble/hashes/argon2'
import { getLogger } from 'utilities/src/logger/logger'

export const PBKDF2_PARAMS: Omit<Pbkdf2Params, 'salt'> & { hash: string } = {
  name: 'PBKDF2',
  iterations: 100000,
  hash: 'SHA-256',
}

/** Argon2id params for key derivation (ToB recommendation; aligns with mobile EncryptionHelper). */
export const ARGON2_PARAMS = {
  name: 'Argon2id' as const,
  m: 65536, // 64 MiB
  t: 3,
  p: 4,
  dkLen: 32,
}

export const AES_GCM_PARAMS: AesKeyGenParams = { name: 'AES-GCM', length: 256 }

const BASE64_CHARS = /^[A-Za-z0-9+/]*=*$/

/** Encodes binary payload to a string for storage (Base64). Uses btoa (browser/RN). */
export function encodeForStorage(payload: ArrayBuffer): string {
  const bytes = new Uint8Array(payload)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0)
  }
  return btoa(binary)
}

/**
 * Decodes a stored string back to bytes. Accepts Base64 (new) or comma-separated bytes (legacy).
 */
export function decodeFromStorage(payload: string): Uint8Array {
  const trimmed = payload.trim()
  if (trimmed.length === 0) {
    return new Uint8Array(0)
  }
  if (BASE64_CHARS.test(trimmed) && !trimmed.includes(',')) {
    try {
      const binary = atob(trimmed)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
      }
      return bytes
    } catch {
      // fall through to legacy
    }
  }
  return new Uint8Array(trimmed.split(',').map((x) => Number(x)))
}

// An encrypted secret with associated metadata required for decryption
export type SecretPayload = {
  ciphertext?: string
  iv: string
  salt: string
  name: string
  iterations: number
  hash: string
  /** When set, use Argon2id for key derivation (new payloads). Omit for legacy PBKDF2. */
  argon2?: { m: number; t: number; p: number }
}
export function generateNewSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(16))
}
export function generateNewIV(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(12))
}

interface EncryptParams {
  plaintext: string
  encryptionKey: CryptoKey
  iv: Uint8Array
  additionalData?: string
}
// encrypts and returns the cipher text
export async function encrypt({
  plaintext,
  encryptionKey,
  iv,
  additionalData,
}: EncryptParams): Promise<string> {
  const encoder = new TextEncoder()
  const aad = encoder.encode(additionalData ?? '')
  const ciphertext = await crypto.subtle.encrypt(
    {
      iv: iv.buffer as ArrayBuffer,
      ...AES_GCM_PARAMS,
      additionalData: aad,
    },
    encryptionKey,
    encoder.encode(plaintext),
  )
  return encodeForStorage(ciphertext)
}

interface DecryptParams {
  encryptionKey: CryptoKey
  ciphertext: Uint8Array
  iv: Uint8Array
  additionalData?: string
}

export async function decrypt({
  encryptionKey,
  ciphertext,
  iv,
  additionalData,
}: DecryptParams): Promise<string | undefined> {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  try {
    // if this is successful, the password is correct. Otherwise it will throw an error
    const aad = encoder.encode(additionalData ?? '')
    const result = await crypto.subtle.decrypt(
      {
        iv: iv.buffer as ArrayBuffer,
        ...AES_GCM_PARAMS,
        additionalData: aad,
      },
      encryptionKey,
      ciphertext.buffer as ArrayBuffer,
    )
    return decoder.decode(result)
  } catch {
    getLogger().debug('crypto', 'decryptPassword', 'incorrect password')
    return undefined
  }
}

export async function exportKey(key: CryptoKey): Promise<string> {
  const rawKey = await window.crypto.subtle.exportKey('raw', key)
  const keyArray = new Uint8Array(rawKey)
  const binaryString = String.fromCharCode.apply(null, [...keyArray])
  const keyBase64 = btoa(binaryString)
  return keyBase64
}

export async function convertBase64SeedToCryptoKey(keyBase64: string): Promise<CryptoKey> {
  const bytes = Uint8Array.from(window.atob(keyBase64), (c) => c.charCodeAt(0))
  return window.crypto.subtle.importKey('raw', bytes, AES_GCM_PARAMS, true, ['encrypt', 'decrypt'])
}

export async function getEncryptionKeyFromPassword(
  password: string,
  secretPayload: SecretPayload,
): Promise<CryptoKey> {
  const salt = decodeFromStorage(secretPayload.salt)

  if (secretPayload.argon2) {
    const { m, t, p } = secretPayload.argon2
    const passwordBytes = new TextEncoder().encode(password)
    const keyBytes = argon2id(passwordBytes, salt, {
      m,
      t,
      p,
      dkLen: ARGON2_PARAMS.dkLen,
    })
    return crypto.subtle.importKey(
      'raw',
      new Uint8Array(keyBytes) as BufferSource,
      AES_GCM_PARAMS,
      true,
      ['encrypt', 'decrypt'],
    )
  }

  const { name, iterations, hash } = secretPayload
  const pbkdf2Params = { salt, name, iterations, hash }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    PBKDF2_PARAMS.name,
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(pbkdf2Params, keyMaterial, AES_GCM_PARAMS, true, [
    'encrypt',
    'decrypt',
  ])
}
