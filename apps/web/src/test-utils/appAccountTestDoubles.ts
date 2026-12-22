/**
 * Test doubles for **`hooks/useAccount`** (the app wrapper), not for `wagmi` directly.
 *
 * Production `useAccount` returns wagmi’s account shape with `chainId` replaced by
 * `UniverseChainId | undefined` (`UseAccountReturnType`). Under `jest.mock('hooks/useAccount')`,
 * supply full status-discriminated objects from these helpers — do not `as unknown` cast
 * incomplete `{ address }` / `{ chainId }` stubs.
 *
 * For mocking **`wagmi`** hooks directly, use `test-utils/wagmiHookTestDoubles.ts`.
 *
 * ## apps/web `as unknown` inventory (A–F)
 * - **A. App account mock (this module)** — status-Extract doubles; no `as unknown`.
 * - **B. Wagmi Connector / hook doubles** — `wagmiHookTestDoubles` + `jestWagmiConnectorStub`.
 * - **C. window.ethereum / MediaQueryList test shells** — typed Window + `matchMediaTestDoubles`.
 * - **D. E2E window probes** — out of scope (diagnostic `page.evaluate` casts).
 * - **E. Production runtime** — Apollo/chainId maps; separate hardening.
 * - **F. Other fixtures** — Chart/Pool Currency; out of scope.
 *
 * @module test-utils/appAccountTestDoubles
 */
import type { UseAccountReturnType } from 'hooks/useAccount'
import type { Address } from 'viem'
import { getAddress } from 'viem'
import type { Connector } from 'wagmi'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'

export type MockAppAccount = UseAccountReturnType
export type MockAppAccountConnected = Extract<MockAppAccount, { status: 'connected' }>
export type MockAppAccountDisconnected = Extract<MockAppAccount, { status: 'disconnected' }>

/** Sentinel address for chain-only fixtures (SUT must not depend on this address). */
const CHAIN_ONLY_SENTINEL_ADDRESS = getAddress('0x0000000000000000000000000000000000000001')

export function createMockAppAccountConnected(options: {
  address: Address
  chainId: UniverseChainId
  connector?: Connector
}): MockAppAccountConnected {
  const { address, chainId, connector } = options
  const wagmiConnected = createMockWagmiAccountConnected({
    address,
    chainId: Number(chainId),
    connector,
  })
  return {
    ...wagmiConnected,
    chainId,
  }
}

export function createMockAppAccountDisconnected(): MockAppAccountDisconnected {
  return createMockWagmiAccountDisconnected()
}

/**
 * Full connected double when the SUT only reads `chainId`.
 * Prefer {@link createMockAppAccountConnected} / {@link createMockAppAccountDisconnected}
 * when address or connection status matter.
 */
export function createMockAppAccountChainOnly(chainId: UniverseChainId): MockAppAccountConnected {
  return createMockAppAccountConnected({
    address: CHAIN_ONLY_SENTINEL_ADDRESS,
    chainId,
  })
}
