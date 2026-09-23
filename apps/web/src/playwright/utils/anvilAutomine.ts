import { setAnvilAutomineForUrl } from 'test-fixtures/anvil/evmMine'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'

/**
 * Toggle Anvil automine (Cypress `cy.hardhat({ automine })` equivalent).
 *
 * Production E2E default is automine **on** — Foundry `ReadyTransactionMiner` seals like
 * mainnet. Never call manual `evm_mine` for the same pending wallet hash while automine is on
 * (remount → `Skipping invalid tx execution … nonce too low`).
 *
 * Use automine **off** only for Cypress intermediate-screens asserts, then seal with
 * `mineMode: 'manual'` / explicit `evm_mine`.
 */
export async function setAnvilAutomine(enabled: boolean): Promise<void> {
  await setAnvilAutomineForUrl(resolveAnvilMainnetRpcHttpUrl(), enabled)
}
