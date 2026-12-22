/**
 * Mainnet fork pins shared by hardhat.config.ts, scripts/check-mainnet-fork.ts and
 * test/fork/permit2.fork.test.ts. The block is pinned so the fork suite is deterministic.
 */
export const MAINNET_FORK_BLOCK = 22_000_000;
export const MAINNET_CHAIN_ID = 1n;

export const CANONICAL_PERMIT2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3';

/** USDT returns no bool from transfer/approve — exercises Permit2's SafeTransferLib path. */
export const USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
/** Holds ~1.14e9 USDT at MAINNET_FORK_BLOCK (same holder as Data-Sync-Utils- fork suite). */
export const USDT_HOLDER = '0x28C6c06298d514Db089934071355E5743bf21d60';
