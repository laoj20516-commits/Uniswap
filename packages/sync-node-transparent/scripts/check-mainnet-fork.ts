/**
 * Read-only preflight for the mainnet fork suite. Fails fast, with the real reason, before
 * Hardhat starts forking: wrong chain, RPC that cannot serve the pinned block, or missing state.
 *
 *   $env:MAINNET_RPC_URL='...'; npx ts-node scripts/check-mainnet-fork.ts
 */
import { Contract, JsonRpcProvider } from 'ethers';
import { CANONICAL_PERMIT2, MAINNET_CHAIN_ID, MAINNET_FORK_BLOCK, USDT, USDT_HOLDER } from './lib/mainnetFork';

const MIN_HOLDER_USDT = 1_000_000_000n; // 1,000 USDT (6 decimals)

async function main(): Promise<void> {
  const rpcUrl = process.env.MAINNET_RPC_URL?.trim();
  if (!rpcUrl) {
    throw new Error('MAINNET_RPC_URL is required (set it in this shell session; never commit it)');
  }

  const provider = new JsonRpcProvider(rpcUrl, undefined, { staticNetwork: true });
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== MAINNET_CHAIN_ID) {
      throw new Error(`MAINNET_RPC_URL must point at Ethereum mainnet; got chainId ${network.chainId}`);
    }

    const [block, permit2Code] = await Promise.all([
      provider.getBlock(MAINNET_FORK_BLOCK),
      provider.getCode(CANONICAL_PERMIT2, MAINNET_FORK_BLOCK),
    ]);
    if (!block) {
      throw new Error(`RPC cannot serve pinned block ${MAINNET_FORK_BLOCK} (archive access required)`);
    }
    if (permit2Code === '0x') {
      throw new Error(`Canonical Permit2 has no code at block ${MAINNET_FORK_BLOCK}`);
    }

    const usdt = new Contract(USDT, ['function balanceOf(address) view returns (uint256)'], provider);
    const holderBalance: bigint = await usdt.balanceOf(USDT_HOLDER, { blockTag: MAINNET_FORK_BLOCK });
    if (holderBalance < MIN_HOLDER_USDT) {
      throw new Error(`USDT holder ${USDT_HOLDER} has only ${holderBalance} at block ${MAINNET_FORK_BLOCK}`);
    }

    console.log(`Mainnet fork preflight passed (chain 1, block ${MAINNET_FORK_BLOCK}, canonical Permit2, USDT holder)`);
  } finally {
    provider.destroy();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Mainnet fork preflight failed: ${message}`);
  process.exitCode = 1;
});
