/**
 * Playwright E2E timeouts composed from `utilities/src/time` (ConnectRPC proxy + GraphQL budgets).
 * Keep magic numbers out of specs/helpers; adjust here when local backend latency changes.
 */
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS,
  EMBEDDED_WALLET_CONNECT_PROXY_TIMEOUT_MS,
  GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS,
  GRAPHQL_META_WEB_TIMEOUT_MS,
  GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS,
  GRAPHQL_TOKEN_PRICE_UPSTREAM_MAX_RETRIES,
  GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS,
  ONE_MINUTE_MS,
  PLAYWRIGHT_WEBSERVER_ANVIL_TIMEOUT_MS,
} from 'utilities/src/time/time'

/** Default per-test budget in `playwright.config.ts` (6× ConnectRPC short/search timeout). */
export const PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS * 6

/** Swap page: mock wallet connect + portfolio GraphQL on cold start. */
export const SWAP_E2E_PAGE_READY_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS * 3

/**
 * Single GET `/__dev/e2e-ready` (or failure-diagnostics health) probe budget.
 * Must stay short: unbounded `page.request.get` hangs eat the whole test timeout while
 * post-failure diagnostics (with a bounded probe) still report e2e-ready 200 + about:blank.
 */
export const E2E_STACK_READY_PROBE_TIMEOUT_MS = GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS

/**
 * Mid-suite webpack recompile: poll `/__dev/e2e-ready` up to 2× short ConnectRPC budget.
 * Must stay under {@link PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS} so waits fail with a clear
 * poll error instead of a generic soft test timeout (LONG ConnectRPC is 300s — stack *boot*
 * only, not in-test polls).
 */
export const E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS * 2

/** After app shell readiness (ChooseInputToken / positions heading): half ConnectRPC short budget. */
export const SMOKE_E2E_POST_SHELL_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS / 2

/** Smoke navigation: shell visibility is the product gate (Statsig already bootstrapped). */
export const SMOKE_E2E_NAV_TIMEOUT_MS =
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS + CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS / 2

/** Playwright/Cypress wallet auto-connect (cold swap + portfolio GraphQL). */
export const E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

/** Legacy redirects: exact paths via index.html script; parameterized routes after React mounts. */
export const REDIRECT_E2E_URL_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

/** Review CTA after amount entry when hitting real `/v1/quote` (stubbed swap tests finish faster). */
export const SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS = 2 * ONE_MINUTE_MS

/** Review modal submit (`TestID.Swap`) after opening review — swap tx + gas can lag quote on cold Anvil. */
export const SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS

/** Form shell visible again after a successful review confirm. */
export const SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS

/** `SwapExecution` describe: three serial flows on one Anvil fork. */
export const SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS = CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS + ONE_MINUTE_MS

/** Permit2 multi-step (approve → sign → swap) on production Anvil automine sealing. */
export const PERMIT2_E2E_DESCRIBE_TIMEOUT_MS = SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS + ONE_MINUTE_MS

/** Anvil fixture teardown: `anvil_reset` while the node may still serve quote RPC. */
export const ANVIL_RESET_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

/** Cross-process Anvil lock: must exceed {@link PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS}. */
export const ANVIL_CROSS_PROCESS_LOCK_WAIT_MS = CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS - ONE_MINUTE_MS

/** Stale lock reclaim for crashed Playwright workers. */
export const ANVIL_CROSS_PROCESS_STALE_LOCK_MS = 3 * ONE_MINUTE_MS

/**
 * Cold local backend GraphQL suites (Explore table, TDP backend smoke): long ConnectRPC + swap shell.
 */
export const BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS =
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS + SWAP_E2E_PAGE_READY_TIMEOUT_MS

/** TDP `TokenWeb` shell (`cache-and-network`); equals `GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS`. */
export const TDP_E2E_PAGE_READY_TIMEOUT_MS = GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS

/** Optional TDP project copy after shell — post-shell gate. */
export const TDP_E2E_PROJECT_METADATA_TIMEOUT_MS = SMOKE_E2E_POST_SHELL_TIMEOUT_MS

/**
 * TokenPrice OHLC chart: upstream gateway per-attempt timeout × (1 + max retries).
 */
export const TDP_E2E_CHART_TIMEOUT_MS =
  GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS * (1 + GRAPHQL_TOKEN_PRICE_UPSTREAM_MAX_RETRIES)

/** TDP backend suites — alias of {@link BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS}. */
export const TDP_E2E_DESCRIBE_TIMEOUT_MS = BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS

/** TDP not-found redirect after React validates address. */
export const TDP_E2E_REDIRECT_TIMEOUT_MS = REDIRECT_E2E_URL_TIMEOUT_MS

/** TDP embedded swap widget (parity with swap page shell). */
export const TDP_E2E_SWAP_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

/** GraphQL `waitForResponse` in Playwright fixtures — equals `GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS`. */
export const GRAPHQL_E2E_RESPONSE_TIMEOUT_MS = GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS

/** Live Universal Search: backend `SearchTokensWeb` / setupProxy GraphQL budget (30s). */
export const UNIVERSAL_SEARCH_LIVE_GRAPHQL_SLA_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS

/** Serial live-backend Universal Search describe (stack + 2× search + TDP URL hops). */
export const UNIVERSAL_SEARCH_LIVE_DESCRIBE_TIMEOUT_MS = BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS

/** Tamagui `TouchableArea` / SVG `domClick` — post-shell interaction budget. */
export const E2E_DOM_CLICK_TIMEOUT_MS = SMOKE_E2E_POST_SHELL_TIMEOUT_MS

/** viem `http` transport for Anvil fork warmup — equals `PLAYWRIGHT_WEBSERVER_ANVIL_TIMEOUT_MS`. */
export const ANVIL_E2E_RPC_TRANSPORT_TIMEOUT_MS = PLAYWRIGHT_WEBSERVER_ANVIL_TIMEOUT_MS

/** Embedded wallet ConnectRPC unary (Challenge / CreateWallet / ListAuthenticators). */
export const EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS = EMBEDDED_WALLET_CONNECT_PROXY_TIMEOUT_MS

/** WebAuthn `PublicKeyCredentialCreationOptions.timeout` in E2E stubs. */
export const EMBEDDED_WALLET_E2E_WEBAUTHN_TIMEOUT_MS = EMBEDDED_WALLET_CONNECT_PROXY_TIMEOUT_MS

/** Cold landing → modal shell (2× ConnectRPC short). */
export const EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS * 2

/** Per-step UI visibility in embedded-wallet flows. */
export const EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS

/** Fast interaction / availability chip / mnemonic word reveal. */
export const EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS = SMOKE_E2E_POST_SHELL_TIMEOUT_MS

/** ExportSeedPhrase / ListAuthenticators — default Playwright per-test budget. */
export const EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS = PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS

/** Portfolio drawer balance after `PortfolioBalances` 200 — ⅔ ConnectRPC short. */
export const EMBEDDED_WALLET_E2E_PORTFOLIO_VISIBLE_TIMEOUT_MS =
  (CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS * 2) / 3

/** `expect().toPass` poll for passkey list rows — 2× `GRAPHQL_META_WEB_TIMEOUT_MS`. */
export const EMBEDDED_WALLET_E2E_POLL_TIMEOUT_MS = GRAPHQL_META_WEB_TIMEOUT_MS * 2

/** Passkey management local-stub describe: long ConnectRPC + default test budget. */
export const EMBEDDED_WALLET_PASSKEY_MANAGEMENT_DESCRIBE_TIMEOUT_MS =
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS + PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS

/** Client-side in-app redirect (ConnectRPC short − meta web budget). */
export const E2E_IN_APP_REDIRECT_TIMEOUT_MS =
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS - GRAPHQL_META_WEB_TIMEOUT_MS

/** Navbar hover / fiat form shell — ⅔ ConnectRPC short. */
export const E2E_NAV_INTERACTION_TIMEOUT_MS = EMBEDDED_WALLET_E2E_PORTFOLIO_VISIBLE_TIMEOUT_MS

/** Landing shell + UK disclaimer modal — smoke nav gate. */
export const LANDING_E2E_PAGE_TIMEOUT_MS = SMOKE_E2E_NAV_TIMEOUT_MS

/** Position detail: loading / not-found gates (2× ConnectRPC short). */
export const POSITION_E2E_LOADING_GATE_TIMEOUT_MS = EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS

/** ListPositions / position detail CTA after ConnectRPC + GraphQL. */
export const POSITION_E2E_READY_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

/**
 * CreatePosition suites: mint path can run 1–2+ minutes on cold Anvil + Trading API.
 * Must exceed {@link PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS} so create-only specs do not starve.
 */
export const POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS =
  PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS + POSITION_E2E_LOADING_GATE_TIMEOUT_MS

/**
 * Remove/Increase: Create mint + second navigation + LP mutation review.
 * Evidence (smoke 20260715-032545): default 180s test budget exhausted after create,
 * so wallet shell never got a full {@link E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS} poll.
 */
export const LIQUIDITY_MUTATION_E2E_TIMEOUT_MS =
  POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS +
  E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS +
  POSITION_E2E_LOADING_GATE_TIMEOUT_MS

/** ListPositions table row after primary shell — `GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS` budget. */
export const POSITION_E2E_LIST_ROW_TIMEOUT_MS = GRAPHQL_E2E_RESPONSE_TIMEOUT_MS

/** PortfolioBalances hover prefetch — post-shell gate. */
export const PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS = SMOKE_E2E_POST_SHELL_TIMEOUT_MS

/** Theme toggle / tooltip / drawer micro-interactions — 2× meta web budget. */
export const E2E_UI_MICRO_INTERACTION_TIMEOUT_MS = EMBEDDED_WALLET_E2E_POLL_TIMEOUT_MS

/** Limit / Buy fiat-on-ramp stub form — alias of {@link E2E_NAV_INTERACTION_TIMEOUT_MS}. */
export const FIAT_ON_RAMP_E2E_FORM_TIMEOUT_MS = E2E_NAV_INTERACTION_TIMEOUT_MS

/** Programmatic chain switch + mock wallet state — ConnectRPC short + token price upstream. */
export const E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS =
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS + GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS

/** UniswapX fill success banner — 2× swap success form budget. */
export const SWAP_E2E_TX_SUCCESS_TIMEOUT_MS = SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS * 2

/** Unitags address lookup + identicon paint — smoke nav gate. */
export const IDENTICON_E2E_LOOKUP_TIMEOUT_MS = SMOKE_E2E_NAV_TIMEOUT_MS

/** ENS `eth_call` on mainnet RPC during identicon load — 2× ConnectRPC short. */
export const IDENTICON_E2E_ENS_RPC_TIMEOUT_MS = EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS

/**
 * Account-drawer ENS name (reverse + forward `eth_call` via `/api/rpc` → Anvil).
 * Hover prefetch (15s) is too short; Anvil ENS reverse alone can exceed it under fork load.
 */
export const PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS = IDENTICON_E2E_ENS_RPC_TIMEOUT_MS
