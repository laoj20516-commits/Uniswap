import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import {
  ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY,
  getEmbeddedWalletStubAccount,
  normalizeTransactionJsonForStub,
  parseSignableMessageForStub,
} from './embeddedWalletLocalStubSigning.js'

describe('embeddedWalletLocalStubSigning', () => {
  const savedPk = process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY']

  beforeEach(() => {
    delete process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY']
  })

  afterEach(() => {
    if (savedPk === undefined) {
      delete process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY']
    } else {
      process.env['EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY'] = savedPk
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
})
