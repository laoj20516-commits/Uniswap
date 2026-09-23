import { useWagmiChainId, useWagmiReadContracts } from 'hooks/wagmiHooks'
import { assume0xAddress } from 'utils/wagmi'
import { erc20Abi } from 'viem'

export function useTokenContractsConstant(
  tokens: string[],
  field: 'name' | 'symbol' | 'decimals' | 'totalSupply',
): { result?: string | number | bigint }[] | undefined {
  const chainId = useWagmiChainId()
  const { data } = useWagmiReadContracts({
    contracts: tokens.map((token) => ({
      chainId,
      address: assume0xAddress(token),
      abi: erc20Abi,
      functionName: field,
    })),
  })
  if (tokens.length === 0) {
    return []
  }
  return data
}
