import { BaseProvider, TransactionReceipt } from '@ethersproject/providers'
import { BigNumber, providers } from 'ethers'
import ERC20_ABI from 'uniswap/src/abis/erc20.json'
import { Erc20 } from 'uniswap/src/abis/types'
import WETH_ABI from 'uniswap/src/abis/weth.json'
import { getWrappedNativeAddress } from 'uniswap/src/constants/addresses'
import { DAI } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ethersTransactionReceipt } from 'uniswap/src/test/fixtures'
import { ContractManager } from 'wallet/src/features/contracts/ContractManager'
import { SignerManager } from 'wallet/src/features/wallet/signing/SignerManager'

export const signerManager = new SignerManager()

export const provider = new providers.JsonRpcProvider()
export const providerManager = {
  getProvider: (): typeof provider => provider,
}

const mockFeeData = {
  maxFeePerPrice: BigNumber.from('1000'),
  maxPriorityFeePerGas: BigNumber.from('10000'),
  gasPrice: BigNumber.from('10000'),
}

type TxProvidersMocks = {
  mockProvider: providers.StaticJsonRpcProvider
  mockProviderManager: {
    getProvider: () => providers.StaticJsonRpcProvider
  }
}

/** Ethers returns `null` when a tx hash is not found (invalidation probe tests). */
export const ETHERS_MISSING_TX = null

const TX_PROBE_RPC_URL = 'http://127.0.0.1:8545'

/**
 * StaticJsonRpcProvider test double with controllable `getTransaction` / `getTransactionCount`
 * (production uses a full provider from `providerManager`; static avoids background network polling in Jest).
 */
export function createTxInvalidationTestProvider(): {
  provider: providers.Provider
  getTransaction: jest.Mock
  getTransactionCount: jest.Mock
} {
  const getTransaction = jest.fn()
  const getTransactionCount = jest.fn()
  const invalidationProvider = new providers.StaticJsonRpcProvider(TX_PROBE_RPC_URL)
  invalidationProvider.getTransaction = getTransaction
  invalidationProvider.getTransactionCount = getTransactionCount
  return { provider: invalidationProvider, getTransaction, getTransactionCount }
}

/** Provider that fails receipt polling (production: `pollForReceipt` → `getTransactionReceipt`). */
export function createTxFailingReceiptPollProvider(error: Error): providers.Provider {
  const receiptPollProvider = new providers.StaticJsonRpcProvider(TX_PROBE_RPC_URL)
  receiptPollProvider.getTransactionReceipt = jest.fn().mockRejectedValue(error)
  return receiptPollProvider
}

/** Provider with controllable `getTransactionCount` (nonce / private RPC saga tests). */
export function createTxNonceProbeProvider(): {
  provider: providers.Provider
  getTransactionCount: jest.Mock
} {
  const getTransactionCount = jest.fn()
  const nonceProbeProvider = new providers.StaticJsonRpcProvider(TX_PROBE_RPC_URL)
  nonceProbeProvider.getTransactionCount = getTransactionCount
  return { provider: nonceProbeProvider, getTransactionCount }
}

/** Block number returned by {@link getTxProvidersMocks} `_getInternalBlockNumber` stub. */
export const TX_MOCK_BLOCK_NUMBER = 18_000_000

export const getTxProvidersMocks = (txReceipt?: TransactionReceipt): TxProvidersMocks => {
  const receipt = txReceipt ?? ethersTransactionReceipt()

  const mockProvider = new providers.StaticJsonRpcProvider(TX_PROBE_RPC_URL, {
    name: 'mainnet',
    chainId: UniverseChainId.Mainnet,
  })
  mockProvider.getBalance = jest.fn().mockResolvedValue(BigNumber.from('1000000000000000000'))
  mockProvider.getGasPrice = jest.fn().mockResolvedValue(BigNumber.from('100000000000'))
  mockProvider.getTransactionCount = jest.fn().mockResolvedValue(1000)
  mockProvider.estimateGas = jest.fn().mockResolvedValue(BigNumber.from('30000'))
  mockProvider.sendTransaction = jest.fn().mockResolvedValue({ hash: '0xabcdef' })
  mockProvider.detectNetwork = jest.fn().mockResolvedValue({
    name: 'mainnet',
    chainId: UniverseChainId.Mainnet,
  })
  mockProvider.getTransactionReceipt = jest.fn().mockResolvedValue(receipt)
  mockProvider.waitForTransaction = jest.fn().mockResolvedValue(receipt)
  mockProvider.getFeeData = jest.fn().mockResolvedValue(mockFeeData)
  mockProvider.getTransaction = jest.fn()
  ;(mockProvider as BaseProvider)._getInternalBlockNumber = jest
    .fn()
    .mockResolvedValue(TX_MOCK_BLOCK_NUMBER)

  const mockProviderManager = {
    getProvider: (): providers.StaticJsonRpcProvider => mockProvider,
  }

  return {
    mockProvider,
    mockProviderManager,
  }
}

export const contractManager = new ContractManager()
contractManager.getOrCreateContract(
  UniverseChainId.Mainnet,
  DAI.address as Address,
  provider,
  ERC20_ABI,
)
contractManager.getOrCreateContract(
  UniverseChainId.Mainnet,
  getWrappedNativeAddress(UniverseChainId.Mainnet) as Address,
  provider,
  WETH_ABI,
)
export const tokenContract = contractManager.getContract(
  UniverseChainId.Mainnet,
  DAI.address as Address,
) as Erc20

export const mockTokenContract = {
  balanceOf: (): BigNumber => BigNumber.from('1000000000000000000'),
  populateTransaction: {},
}

export const mockContractManager = {
  getOrCreateContract: (): typeof mockTokenContract => mockTokenContract,
}
