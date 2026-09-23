/**
 * Playwright wallet connect probe — dumps wagmi account state after modal + programmatic connect.
 *
 * Prereq: Anvil + backend + frontend E2E stack up (see playwright:diagnose:stack).
 * Frontend must be started via playwright:e2e:frontend (REACT_APP_PLAYWRIGHT_E2E=1).
 * Do not use plain `yarn start` — diagnostics hook and mock connector require the E2E bundle.
 *
 * Usage:
 *   yarn workspace @uniswap/interface playwright:diagnose:wallet
 *   yarn g:playwright:diagnose:wallet
 */
import { chromium } from '@playwright/test'

const FRONTEND = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://127.0.0.1:3000').replace(
  /\/$/,
  '',
)

async function readWagmiConnectDiagnosticsFromPage(page) {
  return page.evaluate(() => {
    const read = window.__playwrightReadWagmiConnectDiagnostics__
    if (!read) {
      return {
        timestamp: Date.now(),
        account: {
          address: null,
          isConnected: false,
          isConnecting: false,
          isReconnecting: false,
          status: 'hook_missing',
          chainId: null,
          connectorId: null,
          connectorName: null,
        },
        connectors: [],
        env: {
          playwrightBinding: typeof window.__playwright__binding__ !== 'undefined',
          reactAppPlaywrightE2e: null,
          isPlaywrightEnv: false,
        },
        dom: {
          navbarConnectCount: document.querySelectorAll('[data-testid="navbar-connect-wallet"]').length,
          web3StatusConnectedCount: document.querySelectorAll('[data-testid="web3-status-connected"]').length,
          walletModalVisible: Boolean(document.querySelector('[data-testid="wallet-modal"]')),
          shortAddressVisible: /0x23618e/i.test(document.body?.innerText ?? ''),
        },
      }
    }
    return read()
  })
}

async function attemptPlaywrightMockConnectFromPage(page) {
  return page.evaluate(async () => {
    const read = window.__playwrightReadWagmiConnectDiagnostics__
    const attempt = window.__playwrightAttemptMockConnect__
    if (!read || !attempt) {
      return { ok: false, error: 'Playwright wagmi diagnostics hook missing', after: read?.() }
    }
    const result = await attempt()
    return { ...result, after: read() }
  })
}

function formatDiag(label, diag) {
  const hookMissing = diag?.account?.status === 'hook_missing'
  const mockRegistered = diag.connectors?.some((c) => c.id === 'mock')
  return [
    `[${label}]`,
    hookMissing
      ? '  ERROR: diagnostics hook missing — restart frontend via playwright/start-frontend-e2e.mjs'
      : null,
    `  wagmi: status=${diag.account.status} connected=${diag.account.isConnected} connecting=${diag.account.isConnecting} address=${diag.account.address ?? 'null'}`,
    `  connector: ${diag.account.connectorId ?? 'null'} (${diag.account.connectorName ?? 'n/a'}) chainId=${diag.account.chainId ?? 'null'}`,
    `  dom: navbar-connect=${diag.dom.navbarConnectCount} web3-connected=${diag.dom.web3StatusConnectedCount} wallet-modal=${diag.dom.walletModalVisible} shortAddrInBody=${diag.dom.shortAddressVisible ?? false}`,
    `  env: __playwright__binding__=${diag.env.playwrightBinding} REACT_APP_PLAYWRIGHT_E2E=${diag.env.reactAppPlaywrightE2e ?? 'null'} isPlaywrightEnv=${diag.env.isPlaywrightEnv}`,
    `  connectors: ${(diag.connectors ?? []).map((c) => c.id).join(', ') || '(none)'} (mock=${mockRegistered})`,
  ]
    .filter(Boolean)
    .join('\n')
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()

  await page.addInitScript(() => {
    window.__playwright__binding__ = true
  })

  const swapPath = `${FRONTEND}/swap?eagerlyConnect=false&featureFlagOverrideOff=embedded_wallet`
  console.log('Playwright wallet connect probe')
  console.log(`  url=${swapPath}`)
  console.log('')

  await page.goto(swapPath, { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await page.getByTestId('choose-input-token').waitFor({ state: 'visible', timeout: 120_000 })

  let diag = await readWagmiConnectDiagnosticsFromPage(page)
  console.log(formatDiag('before connect', diag))
  console.log('')

  if (diag.account.status === 'hook_missing') {
    console.log('Cannot continue — rebuild/restart frontend with REACT_APP_PLAYWRIGHT_E2E=1.')
    process.exitCode = 1
    await browser.close()
    return
  }

  await page.getByTestId('navbar-connect-wallet').click()
  await page.getByTestId('wallet-modal').waitFor({ state: 'visible', timeout: 30_000 })

  const mockOption = page.getByTestId('wallet-option-mock')
  if ((await mockOption.count()) > 0) {
    const grid = page.getByTestId('option-grid')
    if ((await grid.getAttribute('data-wallets-grid-expanded')) !== 'true') {
      await page.getByTestId('wallet-modal-other-wallets-toggle').click()
    }
    await mockOption.click()
  } else {
    await page.getByText('Other wallets').click()
    await page.getByTestId('wallet-option-mock').click()
  }

  console.log('Polling wagmi state after Mock Connector click (16s)...')
  const samples = []
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(2000)
    diag = await readWagmiConnectDiagnosticsFromPage(page)
    samples.push(diag)
    console.log(formatDiag(`t+${(i + 1) * 2}s`, diag))
  }
  console.log('')

  const last = samples[samples.length - 1]
  if (!last.account.isConnected && last.dom.web3StatusConnectedCount === 0) {
    console.log('Modal path did not connect — trying programmatic connect(wagmiConfig, mock)...')
    const programmatic = await attemptPlaywrightMockConnectFromPage(page)
    diag = programmatic.after ?? (await readWagmiConnectDiagnosticsFromPage(page))
    console.log(formatDiag('after programmatic connect', diag))
    if (!programmatic.ok) {
      console.log(`  programmatic error: ${programmatic.error}`)
    }
    console.log('')
  }

  const finalDiag = await readWagmiConnectDiagnosticsFromPage(page)
  const connected =
    finalDiag.account.isConnected &&
    finalDiag.dom.web3StatusConnectedCount > 0 &&
    finalDiag.account.address

  if (!connected) {
    console.log('DIAGNOSIS: connect did not reach connected UI state.')
    if (!finalDiag.connectors.some((c) => c.id === 'mock')) {
      console.log('  → mock connector not registered (frontend missing REACT_APP_PLAYWRIGHT_E2E / LOCAL_ANVIL_FORK)')
    } else if (finalDiag.account.isConnecting) {
      console.log('  → wagmi stuck isConnecting=true (RPC/connect pipeline hang)')
    } else if (finalDiag.account.isConnected && finalDiag.dom.web3StatusConnectedCount === 0) {
      console.log('  → wagmi connected but Web3Status missing web3-status-connected (UI branch bug)')
    } else if (!finalDiag.env.isPlaywrightEnv) {
      console.log('  → isPlaywrightEnv() false — Web3Status will not show connecting affordance during cold connect')
    } else {
      console.log('  → modal connectWallet likely no-op or failed silently (Option.tsx catch / in-flight guard)')
    }
    process.exitCode = 1
  } else {
    console.log(`OK connected address=${finalDiag.account.address}`)
  }

  await browser.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
