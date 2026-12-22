import { BigNumber, Signer, providers } from 'ethers'
import { SignerManager } from 'wallet/src/features/wallet/signing/SignerManager'

export type MockSignerStubs = {
  populateTransaction: jest.Mock
  signTransaction: jest.Mock
  connect: jest.Mock
  estimateGas: jest.Mock
  getAddress?: jest.Mock
}

/**
 * Partial ethers Signer for transaction-signer unit tests.
 * Mirrors production {@link NativeSigner}: extend `Signer` and stub only the methods under test.
 */
export class MockTransactionSigner extends Signer {
  constructor(private readonly stubs: MockSignerStubs) {
    super()
  }

  getAddress(): Promise<string> {
    return (
      this.stubs.getAddress?.() ?? Promise.resolve('0x1234567890123456789012345678901234567890')
    )
  }

  signMessage(_message: string | Uint8Array): Promise<string> {
    throw new Error('MockTransactionSigner.signMessage is not implemented')
  }

  connect(provider: providers.Provider): Signer {
    return this.stubs.connect(provider) ?? this
  }

  populateTransaction(
    transaction: providers.TransactionRequest,
  ): Promise<providers.TransactionRequest> {
    return this.stubs.populateTransaction(transaction)
  }

  signTransaction(transaction: providers.TransactionRequest): Promise<string> {
    return this.stubs.signTransaction(transaction)
  }

  estimateGas(transaction: providers.TransactionRequest): Promise<BigNumber> {
    return this.stubs.estimateGas(transaction)
  }
}

export function createMockEthersSigner(stubs: MockSignerStubs): MockTransactionSigner {
  return new MockTransactionSigner(stubs)
}

/** Spy on a real {@link SignerManager} (same class production uses) instead of a cast partial. */
export function createMockSignerManager(getSignerForAccount: jest.Mock): SignerManager {
  const manager = new SignerManager()
  jest.spyOn(manager, 'getSignerForAccount').mockImplementation(getSignerForAccount)
  return manager
}
