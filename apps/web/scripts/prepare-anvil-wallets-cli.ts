/* eslint-disable no-console -- CLI entrypoint */
/**
 * CLI entry for Anvil test-wallet prep (Playwright globalSetup, backend bootstrap, manual runs).
 * Canonical logic: `src/test-fixtures/anvil/testWallet.ts` (+ `permit2Anvil.ts`).
 *
 * Usage (from apps/web): `yarn exec tsx scripts/prepare-anvil-wallets-cli.ts <rpcHttpUrl>`
 * Optional env: `ANVIL_FUND_AMOUNT_ETH`
 */
import { PLAYWRIGHT_ANVIL_TEST_WALLET, ensureAnvilTestWalletsPrepared } from '../src/test-fixtures/anvil/testWallet'

async function main(): Promise<void> {
  const rpcHttpUrl = process.argv[2]?.trim()
  const extraAddresses = process.argv
    .slice(3)
    .map((a) => a.trim())
    .filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a))

  if (!rpcHttpUrl || !rpcHttpUrl.startsWith('http')) {
    console.error(
      '[prepare-anvil-wallets-cli] Usage: tsx scripts/prepare-anvil-wallets-cli.ts <rpcHttpUrl> [0xExtraAddress ...]',
    )
    process.exit(1)
  }
  const amountEth = process.env.ANVIL_FUND_AMOUNT_ETH?.trim()
  await ensureAnvilTestWalletsPrepared(
    rpcHttpUrl,
    extraAddresses.length > 0 ? { amountEth, addresses: extraAddresses } : amountEth ? { amountEth } : undefined,
  )
  console.log('[prepare-anvil-wallets-cli] Funded + impersonated:', PLAYWRIGHT_ANVIL_TEST_WALLET, ...extraAddresses)
}

main().catch((err) => {
  console.error('[prepare-anvil-wallets-cli]', err instanceof Error ? err.message : err)
  process.exit(1)
})
