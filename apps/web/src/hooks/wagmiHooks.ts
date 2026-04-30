import {
  useAccount,
  useChainId,
  useConnect,
  useDisconnect,
  usePublicClient,
  useReadContract,
  useReadContracts,
  useWalletClient,
} from 'wagmi'

export const useWagmiAccount = useAccount
export const useWagmiChainId = useChainId
export const useWagmiPublicClient = usePublicClient
export const useWagmiReadContract = useReadContract
export const useWagmiReadContracts = useReadContracts
export const useWagmiDisconnect = useDisconnect
export const useWagmiConnect = useConnect
export const useWagmiWalletClient = useWalletClient
