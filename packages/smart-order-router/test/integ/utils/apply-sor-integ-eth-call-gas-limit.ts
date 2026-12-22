/**
 * Hardhat EDR keeps the forked mainnet block's gasLimit (~30M at recent forks).
 * Uniswap SOR README requires Hardhat `blockGasLimit: 150_000_000` so production
 * BATCH_PARAMS eth_calls fit (same effective budget as Infura ≈150M rpc.gascap).
 *
 * Mining one empty block applies `networks.hardhat.blockGasLimit` without changing
 * state (no txs). Latest becomes forkBlock+1 with 150M gasLimit.
 *
 * Requires `hardfork: 'cancun'` in hardhat.config for FORK_BLOCK 20444945 —
 * Hardhat 2.28 defaults to Osaka + EIP-7825 16M tx gas cap (not on mainnet at that block).
 *
 * This is **integ/Hardhat environment parity** with production Infura gascap — not a
 * change to AlphaRouter / OnChainQuoteProvider BATCH_PARAMS.
 */
export const SOR_INTEG_ETH_CALL_GAS_LIMIT = 150_000_000

type RpcSender = {
  send(method: string, params: Array<unknown>): Promise<unknown>
}

type HardhatForkApi = {
  fork: (blockNumber?: number) => Promise<unknown>
  provider: RpcSender
}

let forkPatched = false

export async function applySorIntegEthCallGasLimit(provider: RpcSender): Promise<void> {
  const before = (await provider.send('eth_getBlockByNumber', ['latest', false])) as {
    gasLimit: string
    number: string
  }
  const gasLimit = BigInt(before.gasLimit)
  if (gasLimit >= BigInt(SOR_INTEG_ETH_CALL_GAS_LIMIT)) {
    return
  }
  await provider.send('evm_mine', [])
  const after = (await provider.send('eth_getBlockByNumber', ['latest', false])) as {
    gasLimit: string
  }
  const afterGas = BigInt(after.gasLimit)
  if (afterGas < BigInt(SOR_INTEG_ETH_CALL_GAS_LIMIT)) {
    throw new Error(
      `applySorIntegEthCallGasLimit: expected >= ${SOR_INTEG_ETH_CALL_GAS_LIMIT} after evm_mine, got ${afterGas}. ` +
        `Set networks.hardhat.blockGasLimit to 150_000_000 and hardfork to cancun (not Osaka).`
    )
  }
}

/**
 * Wrap `hardhat.fork` so every integ fork activates Infura-class eth_call gas (150M).
 * Call once from Hardhat integ entrypoints (after jest-environment-hardhat loads).
 */
export function installSorIntegHardhatForkGasLimit(): void {
  if (forkPatched) {
    return
  }
  const hardhatGlobal = (globalThis as { hardhat?: HardhatForkApi }).hardhat
  if (!hardhatGlobal?.fork || !hardhatGlobal.provider) {
    throw new Error(
      'installSorIntegHardhatForkGasLimit: global hardhat missing — use @jest-environment hardhat'
    )
  }
  const originalFork = hardhatGlobal.fork.bind(hardhatGlobal)
  hardhatGlobal.fork = async (blockNumber?: number) => {
    const result = await originalFork(blockNumber)
    await applySorIntegEthCallGasLimit(hardhatGlobal.provider)
    return result
  }
  forkPatched = true
}
