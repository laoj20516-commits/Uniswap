import type { EthereumProviderRequestArgs } from './ethereumProviderStub'

/** Same default window as {@link HARDHAT_TIMEOUT} in `./index` (avoid circular import). */
const CHAIN_SWITCH_TIMEOUT_MS = 48_000

/**
 * Human-readable chain labels used in E2E (match app copy / old UI tests).
 * Hex ids must match {@link https://chainlist.org} for the forked Hardhat network.
 */
export const CYPRESS_E2E_CHAIN_HEX = {
  Ethereum: '0x1',
  Polygon: '0x89',
  Optimism: '0xa',
  Arbitrum: '0xa4b1',
} as const

export type CypressE2EChainLabel = keyof typeof CYPRESS_E2E_CHAIN_HEX

/**
 * WEB-4923: Switch chain **without** clicking the in-app chain selector.
 * Uses the same injected EIP-1193 provider (`window.ethereum`) as the dApp, so wagmi receives
 * `chainChanged` from cypress-hardhat’s {@link https://github.com/Uniswap/cypress-hardhat Eip1193} implementation.
 *
 * Do not use {@link Utils.send}(`wallet_switchEthereumChain`) alone for assertions that depend on React/wagmi
 * state — that path hits `JsonRpcProvider.send` and skips the bridge’s `emit('chainChanged')`.
 */
export function switchEthereumChainProgrammatic(chainIdHex: `0x${string}`): Cypress.Chainable<void> {
  return cy.window().then({ timeout: CHAIN_SWITCH_TIMEOUT_MS }, async (win) => {
    const req: EthereumProviderRequestArgs = {
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: chainIdHex }],
    }
    await win.ethereum.request(req)
  })
}

export function switchChainProgrammatic(label: CypressE2EChainLabel): Cypress.Chainable<void> {
  return switchEthereumChainProgrammatic(CYPRESS_E2E_CHAIN_HEX[label])
}
