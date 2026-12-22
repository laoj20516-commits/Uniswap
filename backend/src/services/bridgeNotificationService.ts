/**
 * Bridge Notification Service
 *
 * 对接桥接数据源，用于 transactionNotification(isBridging: true) 时判断交易是否与桥接相关。
 * 数据来源：必须只从 server tokenlist.json（与 bridgeInfo.ts 一致，chainified list）。
 *
 * token-list-bridge-utils 约定：extensions.bridgeInfo[destChainId].tokenAddress = 同代币在目标链上的地址；L1↔L2 双向校验（verify.ts）。
 */

import { getChainId } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import { getBridgeInfo } from '../utils/bridgeInfo.js'
import { getLogger } from '../utils/logger.js'
import type { LocalTransactionDataSource } from '../types/dataSource.types.js'

/** 0x + 40 hex */
const ETH_ADDRESS_REGEX = /^0x[a-f0-9]{40}$/i

function normalizeAddress(addr: string | number | undefined): string | null {
  if (addr == null) {return null}
  const s = String(addr).trim().toLowerCase()
  if (!s || !ETH_ADDRESS_REGEX.test(s)) {return null}
  return s
}

/**
 * Collect all token addresses from a transaction that can be used for bridgeInfo lookup.
 * Includes token0, token1, tokenIn, tokenOut, and pool.token0 / pool.token1.
 */
function collectTokenAddressesFromTransaction(tx: LocalTransactionDataSource): string[] {
  const set = new Set<string>()
  const add = (a: string | null) => {
    if (a) {set.add(a)}
  }

  add(normalizeAddress(tx.token0?.address))
  add(normalizeAddress(tx.token1?.address))
  add(normalizeAddress(tx.tokenIn?.address))
  add(normalizeAddress(tx.tokenOut?.address))
  if (tx.pool?.token0?.address) {add(normalizeAddress(tx.pool.token0.address))}
  if (tx.pool?.token1?.address) {add(normalizeAddress(tx.pool.token1.address))}

  return Array.from(set)
}

/**
 * Check whether a transaction is "bridging-relevant": at least one token in the tx
 * has bridgeInfo (L1↔L2 mapping) in tokenlist.json only.
 * Used when transactionNotification(..., isBridging: true) to filter to only bridge-related notifications.
 *
 * @param chain - GraphQL Chain (e.g. ETHEREUM, ARBITRUM_ONE)
 * @param transaction - Local transaction from getLocalTransactionsByChain
 * @returns true if any token in the tx has bridgeInfo for another chain
 */
export async function isTransactionBridgingRelevant(
  chain: Chain,
  transaction: LocalTransactionDataSource
): Promise<boolean> {
  const chainId = getChainId(chain)
  const addresses = collectTokenAddressesFromTransaction(transaction)
  if (addresses.length === 0) {
    getLogger().debug('bridgeNotificationService', 'isTransactionBridgingRelevant', 'No token addresses in tx', {
      chain,
      chainId,
    })
    return false
  }

  for (const addr of addresses) {
    const bridgeInfo = await getBridgeInfo(addr, chainId)
    if (bridgeInfo && typeof bridgeInfo === 'object' && Object.keys(bridgeInfo).length > 0) {
      getLogger().debug('bridgeNotificationService', 'isTransactionBridgingRelevant', 'Tx has bridged token', {
        chain,
        chainId,
        tokenAddress: addr,
        bridgedChainIds: Object.keys(bridgeInfo),
      })
      return true
    }
  }

  return false
}
