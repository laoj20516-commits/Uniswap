/**
 * Test doubles for **`hooks/useAccount`** (the app wrapper), not for `wagmi` directly.
 *
 * The real hook forwards wagmi’s `useAccount` result and replaces `chainId` with
 * `UniverseChainId | undefined` via `useSupportedChainIdWithConnector`. Under
 * `jest.mock('hooks/useAccount')`, that logic does not run — you only supply an object
 * whose fields match what the code under test reads.
 *
 * - **`createMockAppAccountConnected` / `createMockAppAccountDisconnected`** — start from
 *   wagmi-shaped objects in `wagmiHookTestDoubles` (`createMockWagmiAccountConnected` /
 *   `Disconnected`), then cast to `ReturnType<typeof useAccount>`. Use when you care about
 *   realistic `status`, `connector`, `addresses`, etc.
 * - **`createMockAppAccountChainOnly`** — minimal `{ chainId }` cast. Only safe when the SUT
 *   does not read other `useAccount` fields (or tolerates `undefined`).
 *
 * For mocking **`wagmi`** hooks directly, use `wagmiHookTestDoubles.ts`.
 *
 * @module test-utils/appAccountTestDoubles
 */
import { useAccount } from 'hooks/useAccount'
import type { Address } from 'viem'
import type { Connector } from 'wagmi'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'

export type MockAppAccount = ReturnType<typeof useAccount>

export function createMockAppAccountConnected(options: {
  address: Address
  chainId: UniverseChainId | number
  connector?: Connector
}): MockAppAccount {
  const { address, chainId, connector } = options
  const wagmiConnected = createMockWagmiAccountConnected({
    address,
    chainId: Number(chainId),
    connector,
  })
  return {
    ...wagmiConnected,
    chainId: chainId as MockAppAccount['chainId'],
  } as MockAppAccount
}

export function createMockAppAccountDisconnected(): MockAppAccount {
  return createMockWagmiAccountDisconnected() as unknown as MockAppAccount
}

/** Minimal mock: only `chainId` is defined; use only when the SUT reads nothing else from `useAccount`. */
export function createMockAppAccountChainOnly(chainId: UniverseChainId): MockAppAccount {
  return { chainId } as MockAppAccount
}
