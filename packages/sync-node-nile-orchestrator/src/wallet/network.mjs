import { NILE_GENESIS, CHAIN_IDS, chainIdFromGenesis, networkFromChainId } from '../constants.mjs';

// Network identity comes from the genesis block the wallet's own node reports, never from its hostname:
// TronLink's Nile entry may use api.nileex.io, nile.trongrid.io, or a user-added node. Hosts are recorded for audit only.
const host = node => typeof node?.host === 'string' ? node.host.replace(/\/$/, '') : null;

export async function readTronWebNetwork(tronWeb) {
  if (typeof tronWeb?.trx?.getBlockByNumber !== 'function') throw Error('Wallet TronWeb cannot read the genesis block');
  const block = await tronWeb.trx.getBlockByNumber(0);
  const genesis = typeof block?.blockID === 'string' ? block.blockID.toLowerCase() : null;
  const chainId = chainIdFromGenesis(genesis);
  if (!chainId) throw Error('Wallet node returned no valid genesis blockID');
  return { genesis, chainId, network:networkFromChainId(chainId), fullNode:host(tronWeb.fullNode), solidityNode:host(tronWeb.solidityNode), source:'genesis' };
}

export async function readAdapterNetwork(adapter) {
  if (typeof adapter?.network !== 'function') throw Error('Adapter cannot report its network');
  const n = await adapter.network();
  const chainId = typeof n?.chainId === 'string' ? n.chainId.toLowerCase() : null;
  if (!chainId || !/^0x[0-9a-f]{8}$/.test(chainId)) throw Error('Adapter returned no valid chainId');
  // The adapter derives chainId from the same genesis block; the full hash is not exposed by its API.
  return { genesis:null, chainId, network:networkFromChainId(chainId), fullNode:n.fullNode ?? null, solidityNode:n.solidityNode ?? null, source:'adapter-chainId' };
}

export function assertNile(net) {
  if (net.genesis !== null && net.genesis !== undefined) {
    if (net.genesis !== NILE_GENESIS) throw Error(`Wallet is not on Nile (genesis ${net.genesis})`);
  } else if (net.chainId !== CHAIN_IDS.nile) throw Error(`Wallet is not on Nile (chainId ${net.chainId})`);
  return net;
}
