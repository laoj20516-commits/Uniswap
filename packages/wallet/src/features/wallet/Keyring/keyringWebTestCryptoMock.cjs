'use strict'

/**
 * Shared `jest.mock('./crypto')` factory for `Keyring.test.ts` and opt-in perf tests.
 * Speeds up wrong-password paths (no real Argon2). HD / ethers code is never mocked here.
 */

const path = require('path')

const base64EncryptionKey = '9AUCx5ZQFC60vBL51aEwSCPIvAcalrZv3bRKVnRa3E8='
/** 32-byte zero key; must differ from `base64EncryptionKey` for decrypt mock branching. */
const base64WrongPasswordPlaceholderKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='

function createMock() {
  const actual = jest.requireActual(path.join(__dirname, 'crypto.ts'))

  return {
    ...actual,
    getEncryptionKeyFromPassword: jest.fn(async (password, _secretPayload) => {
      const { SAMPLE_PASSWORD: fixturePassword } = require('uniswap/src/test/fixtures')
      if (password === fixturePassword) {
        return actual.convertBase64SeedToCryptoKey(base64EncryptionKey)
      }
      return actual.convertBase64SeedToCryptoKey(base64WrongPasswordPlaceholderKey)
    }),
    exportKey: jest.fn().mockReturnValue(base64EncryptionKey),
    encrypt: jest.fn().mockResolvedValue('encrypted'),
    decrypt: jest.fn().mockImplementation(async ({ encryptionKey, ciphertext }) => {
      const SAMPLE_SEED_MOCK = [
        'dove',
        'lumber',
        'quote',
        'board',
        'young',
        'robust',
        'kit',
        'invite',
        'plastic',
        'regular',
        'skull',
        'history',
      ].join(' ')
      if (ciphertext === 'fail') {
        return Promise.resolve('an invalid seed phrase that will fail at Wallet.fromMnemonic()')
      }
      const b64 = await actual.exportKey(encryptionKey)
      if (b64 === base64EncryptionKey) {
        return Promise.resolve(SAMPLE_SEED_MOCK)
      }

      return Promise.reject('Wrong password')
    }),
    generateNewSalt: jest
      .fn()
      .mockReturnValue(
        new Uint8Array([
          190, 197, 42, 2, 229, 18, 122, 161, 234, 166, 219, 110, 247, 102, 197, 214,
        ]),
      ),
    generateNewIV: jest
      .fn()
      .mockReturnValue(new Uint8Array([142, 65, 15, 198, 69, 200, 74, 43, 159, 8, 170, 46])),
  }
}

module.exports = {
  createMock,
  base64EncryptionKey,
  base64WrongPasswordPlaceholderKey,
}
