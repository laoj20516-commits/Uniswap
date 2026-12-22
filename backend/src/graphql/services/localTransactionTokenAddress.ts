import {
  CHAIN_ID_TO_CHAIN,
  getStablecoinAddressByChain,
  STABLECOIN_ADDRESSES,
} from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import type { LocalTransactionDataSource } from '../../types/dataSource.types.js'
import { getNativeAddress, isNativeTokenAddress, normalizeChain } from '../utils/validation.js'

const STABLECOIN_QUERY_SYMBOLS = ['USDC', 'USDT', 'DAI', 'USDB', 'BUSD', 'CUSD'] as const

export type StablecoinQuerySymbol = (typeof STABLECOIN_QUERY_SYMBOLS)[number]

/** Token leg on a local transaction row (`localTransactions.json` / unifiedDataSource). */
export type LocalTransactionTokenRef = NonNullable<LocalTransactionDataSource['token0']>

export function extractLocalTransactionTokenAddress(token?: LocalTransactionTokenRef): string {
  if (!token) {
    return ''
  }
  if (token.address) {
    return token.address.toLowerCase()
  }
  if (token.id) {
    if (token.id.includes(':')) {
      return token.id.split(':')[1]?.toLowerCase() ?? token.id.toLowerCase()
    }
    return token.id.toLowerCase()
  }
  return ''
}

function isStablecoinSymbol(symbol: string | undefined): boolean {
  if (!symbol) {
    return false
  }
  const normalized = symbol.trim().toUpperCase()
  return (STABLECOIN_QUERY_SYMBOLS as readonly string[]).includes(normalized)
}

/** All on-chain deployments we recognize for a stablecoin symbol (e.g. USDC on Base, Arbitrum, …). */
export function getKnownStablecoinAddressesForSymbol(symbol: string): Set<string> {
  const sym = symbol.trim().toUpperCase()
  const addresses = new Set<string>()
  for (const chainMap of Object.values(STABLECOIN_ADDRESSES)) {
    if (!chainMap) {
      continue
    }
    for (const [key, addr] of Object.entries(chainMap)) {
      const keyUpper = key.toUpperCase()
      if (keyUpper === sym || keyUpper.startsWith(`${sym}_`)) {
        addresses.add(addr.toLowerCase())
      }
    }
  }
  return addresses
}

/**
 * Local transaction JSON sometimes stores a stablecoin deployment from another chain
 * (e.g. Base USDC 0x833589… on ARBITRUM rows). Remap to this chain's canonical address when
 * the row symbol matches a known stablecoin and the stored address is a known deployment.
 */
export function resolveLocalTransactionTokenAddressForChain(
  chain: Chain,
  token?: LocalTransactionTokenRef,
): string {
  const raw = extractLocalTransactionTokenAddress(token)
  if (!raw || !isStablecoinSymbol(token?.symbol)) {
    return raw
  }

  const canonical = getStablecoinAddressByChain(chain, token!.symbol!.trim())?.toLowerCase()
  if (!canonical || raw === canonical) {
    return raw
  }

  if (getKnownStablecoinAddressesForSymbol(token!.symbol!).has(raw)) {
    return canonical
  }

  return raw
}

export function localTransactionTokenMatchesQueryAddress(
  chain: Chain,
  token: LocalTransactionTokenRef | undefined,
  queryAddressLower: string,
): boolean {
  return resolveLocalTransactionTokenAddressForChain(chain, token) === queryAddressLower
}

/** Subgraph pool/pair token leg (`token0` / `token1` on a pool entity). */
export type SubgraphPoolTokenRef = {
  id?: string | null
  symbol?: string | null
}

/**
 * Resolve the on-chain address for a subgraph pool token on `chain`, remapping known cross-chain
 * stablecoin deployments (e.g. Base USDC stored on an Arbitrum row) to this chain's canonical address.
 */
export function resolveSubgraphPoolTokenAddressForChain(
  chain: Chain,
  token?: SubgraphPoolTokenRef | null,
): string {
  if (!token?.id) {
    return ''
  }
  const idLower = token.id.toLowerCase()
  const addressFromId = idLower.includes(':') ? idLower.split(':')[1] ?? idLower : idLower
  return resolveLocalTransactionTokenAddressForChain(chain, {
    id: idLower,
    address: addressFromId,
    symbol: token.symbol ?? undefined,
  })
}

/**
 * After native-token normalization, remap cross-chain stablecoin deployments for local JSON persistence.
 */
export function normalizePersistedLocalTransactionTokenAddress(
  chain: Chain,
  address: string,
  symbol?: string | null,
): string {
  if (!address) {
    return ''
  }
  return resolveLocalTransactionTokenAddressForChain(chain, {
    address: address.toLowerCase(),
    symbol: symbol ?? undefined,
  })
}

/** Build a localTransactions.json token leg with canonical `{chainId}:{address}` id. */
export function buildPersistedLocalTransactionTokenLeg(
  _chain: Chain,
  chainId: number,
  token: LocalTransactionTokenRef,
  normalizedAddress: string,
): LocalTransactionTokenRef {
  return {
    ...token,
    id: `${chainId}:${normalizedAddress}`,
    address: normalizedAddress,
  }
}

function normalizeTokenLegForPersistence(
  chain: Chain,
  chainId: number,
  token?: LocalTransactionTokenRef,
  symbolHint?: string | null,
): LocalTransactionTokenRef | undefined {
  if (!token) {
    return undefined
  }
  const raw = extractLocalTransactionTokenAddress(token)
  if (!raw) {
    return token
  }
  const afterNative = isNativeTokenAddress(raw, chain) ? getNativeAddress(chain) : raw
  const symbol = token.symbol ?? symbolHint ?? undefined
  const normalized = normalizePersistedLocalTransactionTokenAddress(chain, afterNative, symbol)
  return buildPersistedLocalTransactionTokenLeg(chain, chainId, { ...token, symbol }, normalized)
}

/** Resolve `LocalTransactionDataSource.chain` to GraphQL `Chain` (same helper as localDataService). */
export function resolveLocalTransactionChain(tx: LocalTransactionDataSource): Chain | null {
  if (tx.chain != null && String(tx.chain).trim() !== '') {
    return normalizeChain(tx.chain)
  }
  if (tx.chainId != null) {
    return (CHAIN_ID_TO_CHAIN as Record<number, Chain>)[tx.chainId] ?? null
  }
  return null
}

/** Re-normalize token legs on an existing localTransactions.json row (incremental merge / migration). */
export function normalizeLocalTransactionDataSourceRow(
  tx: LocalTransactionDataSource,
): LocalTransactionDataSource {
  const chain = resolveLocalTransactionChain(tx)
  const chainId = tx.chainId
  if (!chain || chainId == null) {
    return tx
  }

  const token0 = normalizeTokenLegForPersistence(chain, chainId, tx.token0)
  const token1 = normalizeTokenLegForPersistence(chain, chainId, tx.token1)

  if (!tx.pool) {
    return { ...tx, token0, token1 }
  }

  const poolToken0 = normalizeTokenLegForPersistence(
    chain,
    chainId,
    tx.pool.token0 as LocalTransactionTokenRef | undefined,
    tx.token0?.symbol,
  )
  const poolToken1 = normalizeTokenLegForPersistence(
    chain,
    chainId,
    tx.pool.token1 as LocalTransactionTokenRef | undefined,
    tx.token1?.symbol,
  )

  return {
    ...tx,
    token0,
    token1,
    pool: {
      ...tx.pool,
      token0: poolToken0 ? { id: poolToken0.id, address: poolToken0.address } : tx.pool.token0,
      token1: poolToken1 ? { id: poolToken1.id, address: poolToken1.address } : tx.pool.token1,
    },
  }
}
