import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto'
import { mnemonicToAccount } from 'viem/accounts'
import {
  ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC,
  ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY,
  encryptSeedPhraseForStubExport,
  getEmbeddedWalletStubAccount,
  getEmbeddedWalletStubMnemonic,
  normalizeTransactionJsonForStub,
  parseSignableMessageForStub,
} from './embeddedWalletLocalStubSigning.js'

describe('embeddedWalletLocalStubSigning', () => {
  const savedPk = process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY']
  const savedMnemonic = process.env['EMBEDDED_WALLET_LOCAL_STUB_MNEMONIC']

  beforeEach(() => {
    delete process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY']
    delete process.env['EMBEDDED_WALLET_LOCAL_STUB_MNEMONIC']
  })

  afterEach(() => {
    if (savedPk === undefined) {
      delete process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY']
    } else {
      process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY'] = savedPk
    }
    if (savedMnemonic === undefined) {
      delete process.env['EMBEDDED_WALLET_LOCAL_STUB_MNEMONIC']
    } else {
      process.env['EMBEDDED_WALLET_LOCAL_STUB_MNEMONIC'] = savedMnemonic
    }
  })

  it('should treat even-length 0x hex as raw bytes for signMessage', () => {
    expect(parseSignableMessageForStub('0xabcd')).toEqual({ raw: '0xabcd' })
  })

  it('should normalize EIP-1559 transaction JSON', () => {
    const tx = normalizeTransactionJsonForStub({
      chainId: 1,
      nonce: 0,
      to: '0x0000000000000000000000000000000000000001',
      value: '0',
      data: '0x',
      gas: '21000',
      maxFeePerGas: '100000000000',
      maxPriorityFeePerGas: '1000000000',
    })
    expect(tx.type).toBe('eip1559')
    if (tx.type === 'eip1559') {
      expect(tx.maxFeePerGas).toBe(100000000000n)
    }
  })

  it('should derive Anvil account #0 from default private key', () => {
    const acc = getEmbeddedWalletStubAccount()
    expect(acc.source).toBe('privateKey')
    expect(acc.address.toLowerCase()).toBe('0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266')
    expect(ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY.length).toBe(66)
  })

  it('should return default Anvil mnemonic when env override is unset', () => {
    expect(getEmbeddedWalletStubMnemonic()).toBe(ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC)
  })

  it('should lock default mnemonic to Anvil #0 address (ExportSeedPhrase closed loop)', () => {
    // Foundry HD path m/44'/60'/0'/0/0 — same account as ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY.
    const fromMnemonic = mnemonicToAccount(ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC)
    const fromKey = getEmbeddedWalletStubAccount()
    expect(fromMnemonic.address).toBe(fromKey.address)
    expect(ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC.split(/\s+/)).toHaveLength(12)
  })

  it('should RSA-OAEP encrypt mnemonic for client SPKI public key (round-trip)', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicExponent: 0x10001,
    })
    const spkiDer = publicKey.export({ type: 'spki', format: 'der' })
    const b64Spki = spkiDer.toString('base64')
    const mnemonic = getEmbeddedWalletStubMnemonic()
    const encryptedB64 = encryptSeedPhraseForStubExport(mnemonic, b64Spki)
    const decrypted = privateDecrypt(
      {
        key: privateKey,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(encryptedB64, 'base64'),
    )
    expect(decrypted.toString('utf8')).toBe(mnemonic)
    expect(decrypted.toString('utf8').split(/\s+/)).toHaveLength(12)
  })
})
