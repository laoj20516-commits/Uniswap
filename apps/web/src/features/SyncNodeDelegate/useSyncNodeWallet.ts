import { SYNCNODE_DELEGATE_CHAIN_ID } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import { useWagmiAccount, useWagmiPublicClient, useWagmiWalletClient } from 'hooks/wagmiHooks'
import { isAddress } from 'utilities/src/addresses'
import type { Address, PublicClient, WalletClient } from 'viem'

export interface SyncNodeConnectedWallet {
  owner?: Address
  chainId?: number
  connectorId?: string
  walletClient?: WalletClient
}

/**
 * The connected EVM account and its wallet client: the only signer the SyncNode flows prompt.
 * `chainId` is the wallet's own chain, not the app's `useAccount` one, which reads `undefined`
 * for Sepolia whenever testnet mode is off.
 */
export function useSyncNodeConnectedWallet(): SyncNodeConnectedWallet {
  const account = useWagmiAccount()
  const owner: Address | undefined = account.address ? isAddress(account.address) || undefined : undefined
  const { data: walletClient } = useWagmiWalletClient({ chainId: account.chainId, account: owner })
  return { owner, chainId: account.chainId, connectorId: account.connector?.id, walletClient }
}

/** Reads on the SyncNode chain (receipts, account code), independent of the wallet's current chain. */
export function useSyncNodePublicClient(): PublicClient | undefined {
  return useWagmiPublicClient({ chainId: SYNCNODE_DELEGATE_CHAIN_ID })
}
