/**
 * Playwright E2E batch map — production closed-loop coverage.
 *
 * Mirrors archived Cypress cypress/e2e/ categories (see cypress/ARCHIVED.md) and
 * extends them with Playwright-only suites so every *.e2e.test.ts is classified.
 *
 * Diary folders: .tmp/playwright/<batch-id>/<timestamp>/ via PLAYWRIGHT_RUN_TYPE.
 *
 * CJS so run-diary.cjs / Jest can require without ESM transform.
 *
 * @typedef {object} E2eBatch
 * @property {string} id
 * @property {string} title
 * @property {string[]=} [cypress]
 * @property {string[]} specs
 * @property {boolean=} [defaultClosedLoop] Included in yarn playwright:test:batches.
 * @property {boolean=} [special] Needs extra env / stack mode (see notes).
 * @property {string=} [notes]
 */

const E2E_BATCHES = [
  {
    id: 'smoke',
    title: 'App / Pool smoke (no heavy wallet flows)',
    cypress: [],
    specs: [
      'src/pages/App.smoketest.e2e.test.ts',
      'src/pages/Pool/Pool.smoketest.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'redirects',
    title: 'Legacy redirects (incl. Cypress pool → positions)',
    cypress: ['e2e/redirects.test.ts', 'e2e/pool.test.ts'],
    specs: [
      'src/pages/Redirects.basic.e2e.test.ts',
      'src/pages/Redirects.explore.e2e.test.ts',
      'src/pages/Redirects.legacyPool.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'link',
    title: 'Link / deep-link',
    cypress: ['e2e/link.test.ts'],
    specs: ['src/pages/Link.e2e.test.ts'],
    defaultClosedLoop: true,
  },
  {
    id: 'landing',
    title: 'Landing',
    specs: ['src/pages/Landing/Landing.e2e.test.ts'],
    defaultClosedLoop: true,
  },
  {
    id: 'navbar',
    title: 'NavBar',
    specs: [
      'src/pages/NavBar.home.e2e.test.ts',
      'src/pages/NavBar.company.e2e.test.ts',
      'src/pages/NavBar.tab.trade.e2e.test.ts',
      'src/pages/NavBar.tab.explore.e2e.test.ts',
      'src/pages/NavBar.tab.pool.e2e.test.ts',
      'src/pages/NavBar.tdpBottomBar.e2e.test.ts',
      'src/pages/NavBar.mobile.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'errors',
    title: 'Error surfaces',
    specs: ['src/pages/Errors.e2e.test.ts'],
    defaultClosedLoop: true,
  },
  {
    id: 'universal-search',
    title: 'Universal search (stubbed / local)',
    cypress: ['e2e/universal-search.test.ts'],
    specs: ['src/pages/UniversalSearch.e2e.test.ts'],
    defaultClosedLoop: true,
  },
  {
    id: 'wallet',
    title: 'Wallet connection (Cypress wallet-connection)',
    cypress: [
      'e2e/wallet-connection/connect-entry.test.ts',
      'e2e/wallet-connection/switch-network.test.ts',
      'e2e/wallet-connection/*',
    ],
    specs: [
      'src/pages/App/WalletConnection.connect.e2e.test.ts',
      'src/pages/App/WalletConnection.disconnect.e2e.test.ts',
      'src/pages/App/WalletConnection.entry.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.reject.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.unknownError.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.addChain.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.hang.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.formSync.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.multichain.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.urlParam.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.urlParam.currency.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.urlParam.noChain.e2e.test.ts',
      'src/pages/App/WalletConnection.switchNetwork.urlParam.reswitch.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'wallet-dropdown',
    title: 'Wallet dropdown',
    cypress: ['e2e/wallet-dropdown.test.ts'],
    specs: [
      'src/pages/App/WalletDropdown.theme.e2e.test.ts',
      'src/pages/App/WalletDropdown.blocked.e2e.test.ts',
      'src/pages/App/WalletDropdown.testnets.e2e.test.ts',
      'src/pages/App/WalletDropdown.disconnect.e2e.test.ts',
      'src/pages/App/WalletDropdown.systemTheme.e2e.test.ts',
      'src/pages/App/WalletDropdown.localCurrency.e2e.test.ts',
      'src/pages/App/WalletDropdown.mobile.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'mini-portfolio',
    title: 'Mini portfolio',
    cypress: [
      'e2e/mini-portfolio/accounts.test.ts',
      'e2e/mini-portfolio/activity-history.test.ts',
      'e2e/mini-portfolio/pools.test.ts',
      'e2e/mini-portfolio/uniTags.test.ts',
    ],
    specs: [
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.hover.fetch.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.hover.second.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.hover.drawer.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.info.fetch.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.info.virtualize.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.identity.account.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioAccounts.identity.ens.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioActivityHistory.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioPools.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioUniTags.address.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioUniTags.unitag.only.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioUniTags.unitag.primary.e2e.test.ts',
      'src/pages/MiniPortfolio/MiniPortfolioUniTags.ens.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'explore',
    title: 'Explore / token explore (+ filter)',
    cypress: ['e2e/token-explore.test.ts', 'e2e/token-explore-filter.test.ts'],
    specs: [
      'src/pages/Explore/Explore.e2e.test.ts',
      'src/pages/Explore/TokenExplore.e2e.test.ts',
      'src/pages/Explore/TokenExploreFilter.e2e.test.ts',
      'src/pages/PoolDetails/PoolDetails.localStub.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'token-details',
    title: 'Token details',
    cypress: ['e2e/token-details.test.ts'],
    specs: [
      'src/pages/TokenDetails/TokenDetails.warning.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.networkMode.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.testnetMode.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.arbitrumUsdt.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.uni.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.tdpSwap.defaults.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.tdpSwap.navigate.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.tdpSwap.bridge.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.tdpSwap.stateIsolation.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.tdpSwap.amounts.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.chartStale.e2e.test.ts',
      'src/pages/TokenDetails/TokenDetails.nativeLogoGraphql.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'permit2',
    title: 'Permit2',
    cypress: ['e2e/permit2.test.ts'],
    specs: ['src/pages/Swap/Permit2.e2e.test.ts', 'src/pages/Swap/Permit2ConnectEip712.e2e.test.ts'],
    defaultClosedLoop: true,
  },
  {
    id: 'swap',
    title: 'Swap (Cypress swap/* + Playwright swap suite)',
    cypress: [
      'e2e/swap/fees.test.ts',
      'e2e/swap/logging.test.ts',
      'e2e/swap/uniswapxv2.test.ts',
      'e2e/swap/cross-chain-bridge.test.ts',
    ],
    specs: [
      'src/pages/Swap/Swap.balances.e2e.test.ts',
      'src/pages/Swap/Swap.ethUsdc.e2e.test.ts',
      'src/pages/Swap/Swap.fotTdp.e2e.test.ts',
      'src/pages/Swap/Swap.form.e2e.test.ts',
      'src/pages/Swap/Swap.nativeLogoGraphql.e2e.test.ts',
      'src/pages/Swap/Fees.noFee.e2e.test.ts',
      'src/pages/Swap/Fees.uniswapx.e2e.test.ts',
      'src/pages/Swap/Fees.onchain.e2e.test.ts',
      'src/pages/Swap/SwapLogging.e2e.test.ts',
      'src/pages/Swap/UniswapXV2.e2e.test.ts',
      'src/pages/Swap/CrossChainBridge.e2e.test.ts',
      'src/pages/Swap/Wrap.e2e.test.ts',
      'src/pages/Swap/Buy/Buy.amountInput.e2e.test.ts',
      'src/pages/Swap/Buy/Buy.country.e2e.test.ts',
      'src/pages/Swap/Buy/Buy.moonpay.e2e.test.ts',
      'src/pages/Swap/Buy/Buy.nativeLogo.e2e.test.ts',
      'src/pages/Swap/Buy/Buy.quickAmount.e2e.test.ts',
      'src/pages/Swap/Buy/Buy.token.e2e.test.ts',
      'src/pages/Swap/Limit/Limit.e2e.test.ts',
      'src/pages/Swap/Send/Send.e2e.test.ts',
      'src/pages/Swap/Send/SendExecution.cta.e2e.test.ts',
      'src/pages/Swap/Send/SendExecution.review.e2e.test.ts',
      'src/pages/Swap/Send/SendExecution.ens.e2e.test.ts',
      'src/pages/Swap/Send/SendExecution.onchain.e2e.test.ts',
      'src/pages/Swap/SwapSettings.e2e.test.ts',
      'src/pages/Swap/SwapExecution.e2e.test.ts',
      'src/pages/Swap/BatchedSwapExecution.e2e.test.ts',
      'src/pages/Swap/BatchedSwapExtensionExecution.e2e.test.ts',
      'src/pages/Swap/SmartWalletSwapExecution.e2e.test.ts',
      'src/pages/Swap/SmartWalletExtensionEnable.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'liquidity',
    title: 'Liquidity / positions (Pool page + create / mutate)',
    cypress: ['e2e/pool.test.ts'],
    specs: [
      'src/pages/Pool/Pool.e2e.test.ts',
      'src/pages/Pool/Positions/create/CreatePosition.e2e.test.ts',
      'src/pages/Pool/Positions/create/CreatePosition.hookRegistry.e2e.test.ts',
      'src/pages/IncreaseLiquidity/IncreaseLiquidity.e2e.test.ts',
      'src/pages/RemoveLiquidity/RemoveLiquidity.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'components',
    title: 'Shared UI components',
    specs: [
      'src/components/Identicon/Identicon.e2e.test.ts',
      'src/components/Tooltip.e2e.test.ts',
      'src/components/Charts/ChartModel.selectors.e2e.test.ts',
      'src/components/Banner/Outage/OutageBanner.selectors.e2e.test.ts',
      'src/components/NavBar/DownloadApp/Modal/GetStarted.e2e.test.ts',
    ],
    defaultClosedLoop: true,
  },
  {
    id: 'embedded-wallet',
    title: 'Embedded wallet / passkey local stub',
    specs: [
      'src/pages/App/embeddedWalletLocalStub.e2e.test.ts',
      'src/components/AccountDrawer/PasskeyMenu/passkeyManagement.localStub.e2e.test.ts',
      'src/components/NavBar/DownloadApp/Modal/GetStarted.localStub.e2e.test.ts',
    ],
    defaultClosedLoop: true,
    notes: 'Requires Playwright E2E bundle + local stub fixtures (REACT_APP_PLAYWRIGHT_E2E=1).',
  },
  {
    id: 'extension-passkey',
    title: 'Extension passkey import (chromium-extension)',
    specs: [
      'src/pages/ExtensionPasskeyAuthPopUp/extensionPasskeyImport.localStub.extension.e2e.test.ts',
    ],
    special: true,
    defaultClosedLoop: false,
    notes: 'Headed Chromium + Extension load; yarn playwright:test:extension-passkey.',
  },
  {
    id: 'live-backend',
    title: 'Live backend (no tradingApi stub)',
    specs: [
      'src/pages/Swap/Swap.liveBackend.e2e.test.ts',
      'src/pages/Swap/CrossChainBridge.liveBackend.e2e.test.ts',
      'src/pages/UniversalSearch.liveBackend.e2e.test.ts',
    ],
    special: true,
    defaultClosedLoop: false,
    notes: 'Live SearchTokensWeb via UniversalSearch.liveBackend.e2e.test.ts prepare helper (not PLAYWRIGHT_E2E_LIVE_SEARCH env).',
  },
  {
    id: 'uniswapx-live-fill',
    title: 'UniswapX V2 Anvil live fill (RFQ cosign + reactor.execute)',
    specs: ['src/pages/Swap/UniswapXV2.liveFill.e2e.test.ts'],
    special: false,
    defaultClosedLoop: true,
    notes:
      'Local production closed loop (DUTCH_V2 → cosign → reactor.execute). Warm stack enables UNISWAPX_LOCAL_COSIGNER + FILL; ' +
      'run-playwright-local / non-CI default enables the spec. CI: set UNISWAPX_E2E_LIVE_FILL=1 or use this batch. Opt out: UNISWAPX_E2E_LIVE_FILL=0.',
  },
  {
    id: 'production-smoke',
    title: 'Production CRA build smoke',
    specs: ['src/pages/App.productionBuild.smoketest.e2e.test.ts'],
    special: true,
    defaultClosedLoop: false,
    notes: 'Use PLAYWRIGHT_PRODUCTION_BUILD=1 / playwright:smoke:production path.',
  },
]

/** @returns {E2eBatch[]} */
function listE2eBatches() {
  return E2E_BATCHES.slice()
}

/** @param {string} id @returns {E2eBatch | undefined} */
function getE2eBatch(id) {
  const key = String(id || '')
    .trim()
    .toLowerCase()
  return E2E_BATCHES.find((batch) => batch.id === key)
}

/** Specs in `defaultClosedLoop` batches (warm Anvil stack). */
function listDefaultClosedLoopSpecs() {
  return E2E_BATCHES.filter((batch) => batch.defaultClosedLoop).flatMap((batch) => batch.specs)
}

/** Every classified spec path (including special batches). */
function listAllClassifiedE2eSpecs() {
  return Array.from(new Set(E2E_BATCHES.flatMap((batch) => batch.specs))).sort()
}

/** @returns {string[]} batch ids for `yarn playwright:test:batches` */
function listDefaultClosedLoopBatchIds() {
  return E2E_BATCHES.filter((batch) => batch.defaultClosedLoop).map((batch) => batch.id)
}

module.exports = {
  E2E_BATCHES,
  listE2eBatches,
  getE2eBatch,
  listDefaultClosedLoopSpecs,
  listAllClassifiedE2eSpecs,
  listDefaultClosedLoopBatchIds,
}