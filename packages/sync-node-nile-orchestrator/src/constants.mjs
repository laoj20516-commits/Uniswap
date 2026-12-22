// Dependency-free so browser wallet modules can share network identity with the Node core.
export const NILE_GENESIS = '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
export const NILE_ORIGIN = 'https://nile.trongrid.io';
// TRON chainId = last 4 bytes of the genesis blockID (same derivation as @tronweb3/tronwallet-adapter-tronlink).
export const CHAIN_IDS = Object.freeze({ mainnet:'0x2b6653dc', shasta:'0x94a9059e', nile:'0xcd8690dc' });
export function chainIdFromGenesis(blockID) {
  return typeof blockID === 'string' && /^[0-9a-fA-F]{64}$/.test(blockID) ? `0x${blockID.slice(-8).toLowerCase()}` : null;
}
export function networkFromChainId(chainId) {
  return Object.entries(CHAIN_IDS).find(([, id]) => id === chainId)?.[0] ?? 'unknown';
}
// Pinned Nile USDT; hex form duplicated here (no TronWeb in the browser bundle) and asserted equal in tests.
export const NILE_USDT = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
export const NILE_USDT_HEX = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
// Solid USDT deployment transaction (history evidence under contracts/nile/), used as a read-only lookup target.
export const NILE_USDT_DEPLOYMENT = Object.freeze({ txID:'bdcdf7400c577ada7fad9a2a8b1203fcb1950aeb00ce2bf7eacd46992d49e472', blockNumber:7086002 });
