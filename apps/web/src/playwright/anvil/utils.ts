import { Address, createTestClient, erc20Abi, http, publicActions, walletActions } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { PLAYWRIGHT_ANVIL_TEST_WALLET_PRIVATE_KEY } from 'test-fixtures/anvil/anvilTestWalletAddress'
import { mainnet } from 'viem/chains'
import { concat, keccak256, pad, toHex } from 'viem/utils'
import { evmMineOneBlock } from 'test-fixtures/anvil/evmMine'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import type { AnvilRpcClient, AnvilTestClient } from 'playwright/anvil/types'
import { ANVIL_E2E_RPC_TRANSPORT_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'

export const ONE_MILLION_USDT = 1_000_000_000_000n

// This client must be in "anvil" mode:
export const anvilClient = createTestClient({
  account: privateKeyToAccount(PLAYWRIGHT_ANVIL_TEST_WALLET_PRIVATE_KEY),
  chain: mainnet,
  mode: 'anvil',
  transport: http('http://127.0.0.1:8545'),
})

/** Same stack as `test-fixtures/anvil/permit2Anvil.ts` — test client + public + wallet actions. */
export function createAnvilRpcClient(): AnvilTestClient {
  return anvilClient.extend(publicActions).extend(walletActions) as AnvilTestClient
}

/** Playwright global setup / fork warmup — same client stack with a custom Anvil RPC URL. */
export function createAnvilRpcClientForUrl(rpcHttpUrl: string): AnvilTestClient {
  return createTestClient({
    chain: mainnet,
    mode: 'anvil',
    transport: http(rpcHttpUrl, { timeout: ANVIL_E2E_RPC_TRANSPORT_TIMEOUT_MS }),
  })
    .extend(publicActions)
    .extend(walletActions) as AnvilTestClient
}

export const anvilRpcClient = createAnvilRpcClient()

export type { AnvilPublicRpcClient, AnvilRpcClient, AnvilTestClient } from 'playwright/anvil/types'

/**
 * For a mapping(address => uint256) at slot `mappingSlot`,
 * the key for `balances[user]` is keccak256(abi.encodePacked(user, mappingSlot)).
 */
function getBalanceSlotKey(user: Address, mappingSlot: number): `0x${string}` {
  // user must be left-padded to 32 bytes, and the slot number must be 32 bytes.
  const paddedUser = pad(user, { size: 32 }) // 32-byte address
  const paddedSlot = pad(`0x${mappingSlot.toString(16)}`, { size: 32 }) // 32-byte slot

  return keccak256(concat([paddedUser, paddedSlot])) as `0x${string}`
}

/**
 * Sets `newBalance` for `user` in the ERC20 at `erc20Address` using Anvil's `anvil_setStorageAt`.
 *
 * @param erc20Address The ERC20 contract address
 * @param user The address whose balance you want to set
 * @param newBalance Desired balance in wei (BigInt)
 * @param mappingSlot The storage slot number where `_balances` mapping is located.
 */
async function setErc20BalanceViaStorage(
  client: AnvilRpcClient,
  erc20Address: Address,
  user: Address,
  newBalance: bigint,
  mappingSlot: number = 0,
) {
  // 1. Compute the correct storage key for user's balance
  const balanceSlotKey = getBalanceSlotKey(user, mappingSlot)

  // 2. Encode `newBalance` as a 32-byte hex
  //    EVM stores uint256 in big-endian 32-byte.
  const encodedBalance = toHex(newBalance, { size: 32 })

  // 3. Call `anvil_setStorageAt` so that `balances[user] = newBalance`.
  //    This is an Anvil *custom* JSON-RPC method (not part of standard Ethereum).
  await client.setStorageAt({
    address: erc20Address,
    index: balanceSlotKey,
    value: encodedBalance,
  })

  // 4. Mine a block to lock in state (Foundry `evm_mine`, not viem `anvil_mine`).
  await evmMineOneBlock(resolveAnvilMainnetRpcHttpUrl(), ANVIL_E2E_RPC_TRANSPORT_TIMEOUT_MS)
}

/**
 * Try setting the ERC20 balance using common `_balances` mapping slots until `balanceOf` matches.
 * Writing every candidate slot (previous behavior) could leave a wrong final slot and zero `balanceOf`.
 */
export async function setErc20BalanceWithMultipleSlots(
  client: AnvilRpcClient,
  erc20Address: Address,
  user: Address,
  newBalance: bigint,
) {
  const commonSlots = [0, 1, 2, 3, 9]
  let lastError: unknown

  for (const slot of commonSlots) {
    try {
      await setErc20BalanceViaStorage(client, erc20Address, user, newBalance, slot)
      const onChain = await client.readContract({
        address: erc20Address,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [user],
      })
      if (onChain === newBalance) {
        return
      }
    } catch (error) {
      lastError = error
    }
  }

  throw new Error(
    `Failed to set ERC20 balance for ${erc20Address} (user=${user}, amount=${newBalance.toString()})` +
      (lastError instanceof Error ? `: ${lastError.message}` : ''),
  )
}
