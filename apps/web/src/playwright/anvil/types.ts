import type {
  Abi,
  ContractFunctionName,
  DropTransactionParameters,
  EIP1193RequestFn,
  GetBalanceParameters,
  GetBlockNumberParameters,
  GetTransactionReceiptParameters,
  GetTransactionReceiptReturnType,
  GetTxpoolContentReturnType,
  ImpersonateAccountParameters,
  MineParameters,
  ReadContractParameters,
  ReadContractReturnType,
  ResetParameters,
  SetStorageAtParameters,
  Transaction,
  WriteContractParameters,
  WriteContractReturnType,
} from 'viem'

/**
 * Minimal viem RPC surface used by Playwright Anvil helpers (read + Anvil state ops).
 * Matches `createTestClient(...).extend(publicActions).extend(walletActions)` without exporting viem’s full inference.
 */
export interface AnvilRpcClient {
  readContract: <
    const abi extends Abi | readonly unknown[],
    functionName extends ContractFunctionName<abi, 'pure' | 'view'>,
  >(
    parameters: ReadContractParameters<abi, functionName>,
  ) => Promise<ReadContractReturnType<abi, functionName>>
  setStorageAt: (parameters: SetStorageAtParameters) => Promise<void>
  mine: (parameters: MineParameters) => Promise<void>
  request: EIP1193RequestFn
  reset: (parameters?: ResetParameters) => Promise<void>
  getBalance: (parameters: GetBalanceParameters) => Promise<bigint>
  getTxpoolContent: () => Promise<GetTxpoolContentReturnType>
  dropTransaction: (parameters: DropTransactionParameters) => Promise<void>
}

/**
 * viem `publicActions` surface on the Playwright Anvil client (block + receipt reads for E2E swap).
 * Matches `createTestClient(...).extend(publicActions)` without exporting viem’s full inference.
 */
export interface AnvilPublicRpcClient extends AnvilRpcClient {
  getBlockNumber: (parameters?: GetBlockNumberParameters) => Promise<bigint>
  getBlock: (parameters: {
    blockNumber: bigint
    includeTransactions: true
  }) => Promise<{ transactions: Pick<Transaction, 'from' | 'hash'>[] }>
  getTransactionReceipt: (
    parameters: GetTransactionReceiptParameters,
  ) => Promise<GetTransactionReceiptReturnType>
}

/**
 * Full Anvil test client for E2E fork prep (`permit2Anvil`, global setup).
 * Extends {@link AnvilPublicRpcClient} with impersonation + contract writes used by Cypress parity helpers.
 */
export interface AnvilTestClient extends AnvilPublicRpcClient {
  impersonateAccount: (parameters: ImpersonateAccountParameters) => Promise<void>
  writeContract: <
    const abi extends Abi | readonly unknown[],
    functionName extends ContractFunctionName<abi, 'nonpayable' | 'payable'>,
  >(
    parameters: WriteContractParameters<abi, functionName>,
  ) => Promise<WriteContractReturnType>
}
