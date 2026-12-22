import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { ensureLeading0x } from 'uniswap/src/utils/addresses'
import {
  createWalletClient,
  defineChain,
  hashMessage,
  hashTypedData,
  http,
  keccak256,
  parseSignature,
  serializeTransaction,
  type Address,
  type Hex,
  type TransactionSerializable,
  type WalletClient,
} from 'viem'
import { toAccount } from 'viem/accounts'
import { hashAuthorization, type Authorization } from 'viem/experimental'
import { Keyring } from 'wallet/src/features/wallet/Keyring/Keyring'

/** Builds a viem `WalletClient` backed by the wallet Keyring (mobile / extension native signer). */
export function createKeyringViemWalletClient(address: string, chainId: number): WalletClient {
  if (!isUniverseChainId(chainId)) {
    throw new Error(`Unsupported chainId ${chainId}`)
  }
  const chainInfo = getChainInfo(chainId)
  const rpcUrl = chainInfo.rpcUrls.default.http[0]
  if (!rpcUrl) {
    throw new Error(`No default RPC URL for chainId ${chainId}`)
  }

  const chain = defineChain({
    id: chainId,
    name: chainInfo.name,
    nativeCurrency: {
      name: chainInfo.nativeCurrency.name,
      symbol: chainInfo.nativeCurrency.symbol,
      decimals: chainInfo.nativeCurrency.decimals,
    },
    rpcUrls: {
      default: { http: [rpcUrl] },
    },
  })

  const account = toAccount({
    address: address as Address,
    async sign({ hash }) {
      const signature = await Keyring.signHashForAddress(address, hash.slice(2), chainId)
      return ensureLeading0x(signature) as Hex
    },
    async signMessage({ message }) {
      if (typeof message === 'string') {
        const signature = await Keyring.signMessageForAddress(address, message)
        return ensureLeading0x(signature) as Hex
      }
      const hash = hashMessage(message)
      const signature = await Keyring.signHashForAddress(address, hash.slice(2), chainId)
      return ensureLeading0x(signature) as Hex
    },
    async signTypedData(parameters) {
      const hash = hashTypedData(parameters)
      const signature = await Keyring.signHashForAddress(address, hash.slice(2), chainId)
      return ensureLeading0x(signature) as Hex
    },
    async signTransaction(transaction, { serializer = serializeTransaction } = {}) {
      const tx = {
        ...transaction,
        chainId: transaction.chainId ?? chainId,
      } as TransactionSerializable
      const signableTransaction =
        tx.type === 'eip4844' ? ({ ...tx, sidecars: false } as TransactionSerializable) : tx
      const hash = keccak256(serializer(signableTransaction))
      const signatureHex = await Keyring.signTransactionHashForAddress(
        address,
        hash.slice(2),
        chainId,
      )
      const signature = parseSignature(ensureLeading0x(signatureHex) as Hex)
      return serializer(tx, signature)
    },
    async signAuthorization(authorization: Authorization) {
      const digest = hashAuthorization(authorization)
      const signature = await Keyring.signHashForAddress(address, digest.slice(2), chainId)
      const parsed = parseSignature(ensureLeading0x(signature) as Hex)
      return {
        address: authorization.contractAddress,
        chainId: authorization.chainId,
        nonce: authorization.nonce,
        ...parsed,
      }
    },
  })

  return createWalletClient({
    account,
    chain,
    transport: http(rpcUrl),
  })
}
