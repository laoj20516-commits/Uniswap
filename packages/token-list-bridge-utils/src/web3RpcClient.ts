import Web3 from 'web3'

/**
 * Web3 instance used for ERC20 metadata reads (see providers/index hasExistingTokenContract).
 * @see types/web3.d.ts — default export construct signature for NodeNext / tsup DTS.
 */
export type Web3EthClient = Web3

export function createWeb3RpcClient(rpcUrl: string): Web3EthClient {
  return new Web3(rpcUrl)
}

/** No-arg client; call `setProvider` before RPC (providers/index pattern). */
export function createWeb3ModuleClient(): Web3EthClient {
  return new Web3()
}
