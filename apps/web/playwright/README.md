# Playwright E2E scripts

Node-side orchestration for Playwright. Config lives one level up: [`playwright.config.ts`](../playwright.config.ts).

**Test code** (fixtures, mocks, utils) lives in [`src/playwright/`](../src/playwright/), not in this folder.

**Reports and traces** go to [`apps/web/test-results/`](../test-results/) (`results.json`, `results.xml`, trace/video on failure). See [docs/E2E-artifacts.md](../docs/E2E-artifacts.md).

---

## Local vs CI (official paths)

| Context | Frontend | How tests start |
|---------|----------|-----------------|
| **Local default** (`playwright:test`) | CRA dev (`start-frontend-e2e.mjs`) | **Warm stack required** — probes `GET /__dev/e2e-ready`, reuses `:8545/:4000/:3000` (no webServer cold boot). Runs the full selected set; does **not** stop on first failure (`PLAYWRIGHT_MAX_FAILURES=1` for fail-fast) |
| **Local cold / diagnostics** (`playwright:test:cold`) | CRA dev | Playwright cold-starts full webServer stack (Tamagui first compile ~5–10 min) |
| **CI / production parity** (`PLAYWRIGHT_PRODUCTION_BUILD=1`, `playwright:test:production`) | CRA **build** + Pages middleware proxy (`production-pages-static-server.mjs`) | Same-origin relative API paths as Cloudflare `_middleware.ts`; pre-build via `playwright:build:e2e-production` |
| **CI setupProxy smoke** | CRA dev (`PLAYWRIGHT_PRODUCTION_BUILD=0`) | `playwright:smoke` — tests `/v2` proxy via setupProxy |

Local Playwright **does not** cold-start Tamagui/webpack on `playwright:test`. Start the stack once per session, then re-run tests in seconds.

```bash
# Terminal 1 — once per session (first cold compile may take long; watch for `stack readiness OK`)
yarn workspace @uniswap/interface playwright:e2e:stack

# Terminal 2 — after Terminal 1 prints `stack readiness OK` (authoritative; not a timeout guess)
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test --workers=1 src/pages/TokenDetails/TokenDetails.tdpSwap.e2e.test.ts

# Optional: wait up to 10 min for warm/recompile only (may fail on first cold — use preflight instead)
yarn workspace @uniswap/interface playwright:e2e:stack:wait-ready
```

Do **not** run `playwright:cleanup` between warm iterations — it kills the stack and clears the compile-cache benefit.

### Official closed loop

```mermaid
flowchart LR
  T1["Terminal 1\nplaywright:e2e:stack"]
  OK["[Frontend] stack readiness OK"]
  T2P["Terminal 2\npreflight:stack"]
  T2T["Terminal 2\nplaywright:test"]
  FAIL["test failure"]
  DIAG["e2e-failure-diagnostics.json\n+ trace.zip"]
  PARSE["playwright:diagnose:trace-failure"]

  T1 --> OK --> T2P --> T2T
  T2T -->|pass| T2T
  T2T -->|fail| FAIL --> DIAG --> PARSE
  PARSE --> T2P
```

| Layer | Single source |
|-------|----------------|
| Timeouts | `resolve-e2e-urls.mjs` — dev **10m**, production inline build **30m**, pre-built serve **2m** |
| CLI messages | `e2e-official-stack-flow.mjs` |
| Reuse / cleanup | `playwright-e2e-reuse.cjs` |
| Trace DOM presets | `trace-parse-lib.mjs` → `TRACE_DOM_PRESETS` |

---

## Stack (when webServer runs)

Playwright `webServer` starts up to three processes unless skipped via env (CI, `playwright:test:cold`, or local warm reuse):

| Port | Process | Script | Notes |
|------|---------|--------|--------|
| `:8545` | Anvil | `start-anvil-e2e.mjs` | Mainnet fork; Tenderly fallback when Infura/QuickNode fail |
| `:18545` | Anvil prepare ready | `run-anvil-fork.mjs` (after wallet prepare) | `GET /ready` — Playwright waits for fund + Permit2 snapshot, not TCP :8545 alone |
| `:4000` | Backend | `start-backend-e2e.mjs` | GraphQL + Trading API; Anvil-exclusive RPC; V4 List/GetPosition Prefer PositionManager (see LP section) |
| `:3000` | Frontend | `start-frontend-e2e.mjs` or `start-frontend-production-e2e.mjs` | Dev: **`REACT_APP_PLAYWRIGHT_E2E=1`** + `GET /__dev/e2e-ready`. Production: CRA build + Pages middleware proxy, probes `GET /` |

Do **not** use plain `yarn start` for wallet/swap E2E — use `playwright:e2e:frontend` or let Playwright start the stack.

Windows: backend `stdout` is `ignore` in config to avoid pipe deadlocks; Anvil/Frontend logs appear as `[WebServer] [Anvil]` / `[Frontend]` in the test terminal.

---

## Scripts

| Script | Role |
|--------|------|
| `e2e-official-stack-flow.mjs` | **Official local workflow messages** (Terminal 1/2, failure hints) — single source |
| `start-e2e-stack.mjs` | **Official stack entry** — native Anvil → Backend + Frontend (`e2e-tcp-wait.mjs`; no `concurrently` / no Node DEP0060) |
| `wait-e2e-ready.mjs` | Poll `GET /__dev/e2e-ready` until stack is warm (replaces `wait-on`) |
| `e2e-tcp-wait.mjs` | Native TCP readiness wait for Anvil `:8545` |
| `run-playwright-local.mjs` | **Local `playwright:test` entry** — probe warm stack or exit with instructions |
| `playwright-e2e-reuse.cjs` | Shared reuse / cleanup / production-frontend policy |
| `preflight-e2e-stack.mjs` | Exit 0/1 when `GET /__dev/e2e-ready` is up |
| `start-anvil-e2e.mjs` | Spawn Anvil for `webServer` |
| `start-backend-e2e.mjs` | Spawn backend for `webServer` |
| `start-frontend-e2e.mjs` | Spawn CRA dev frontend (`REACT_APP_PLAYWRIGHT_E2E=1`) |
| `start-frontend-production-e2e.mjs` | CRA production build (or reuse) + Pages middleware static server |
| `production-pages-static-server.mjs` | Express static `build/` + `_middleware` proxy to backend :4000 |
| `production-pages-proxy-routes.mjs` | Shared routing rules (`/api/*`, `/v1/*`, `/v2/*`, `/web/*`) |
| `production-e2e-build-env.mjs` | CRA build env (relative API paths + Anvil harness; no absolute URL overrides) |
| `build-production-e2e.mjs` | Pre-build CRA outside webServer timeout (`PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1`) |
| `cleanup-e2e-stack.mjs` | Kill stale `:8545/:4000/:3000` listeners (CI / explicit cold) |
| `diagnose-e2e-stack.mjs` | Probe Anvil → backend → frontend `/api/rpc` |
| `diagnose-wallet-connect.mjs` | Dump wagmi + DOM after mock connect (stack must be up) |
| `resolve-e2e-urls.mjs` | Backend health URL, frontend `baseURL`, fixed webServer timeouts |
| `e2e-local-proxy-bypass.mjs` | Loopback proxy bypass for localhost RPC/GraphQL |
| `e2e-process-utils.mjs` | Windows-safe spawn; prefixed child logs |
| `with-module-aliases.cjs` | CLI wrapper (CI, cold, production, batch scripts) |
| `parse-trace-console.mjs` / `parse-trace-dom-testids.mjs` / `parse-trace-network.mjs` | Offline trace parsers (accept `trace.zip`) |
| `parse-trace-failure.mjs` | Unified offline report: console + network + DOM probes |
| `diagnose-trace-failure.mjs` | Find newest `test-results/**/trace.zip` and run unified report |
| `trace-parse-lib.mjs` / `trace-parse-utils.mjs` | Shared parsers + zip extraction; DOM presets in **`TRACE_DOM_PRESETS`** (single source) |

---

## Commands

## Cypress-parity batches (production closed loop)

Source of truth: [`e2e-batches.cjs`](./e2e-batches.cjs) — every `*.e2e.test.ts` is classified; diaries go to `.tmp/playwright/<batch-id>/`.

```bash
# Terminal 1
yarn workspace @uniswap/interface playwright:e2e:stack:start

# Terminal 2 — after stack readiness OK
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test:batch:list
yarn workspace @uniswap/interface playwright:test:batch:wallet
yarn workspace @uniswap/interface playwright:test:batches
```

Aliases: `playwright:test:wallet`, `playwright:test:swap`, `playwright:test:uniswapx-live-fill`, `playwright:test:mini-portfolio`, `playwright:test:pool` (= liquidity), `playwright:test:redirects`.


```bash
# Local — requires warm stack (see "Local vs CI" above)
yarn workspace @uniswap/interface playwright:test

# Explicit cold dev boot (diagnostics only; Tamagui ~5–10 min)
yarn workspace @uniswap/interface playwright:test:cold

# Production build parity (CRA build + wrangler; CI path)
yarn workspace @uniswap/interface playwright:test:production

# Reuse manual stack without run-playwright-local probe
yarn workspace @uniswap/interface playwright:test:reuse-stack --workers=1 src/pages/…

# Permit2 — CI / fresh stack (cold Anvil + backend + frontend; do not reuse stale stack)
yarn workspace @uniswap/interface playwright:test:permit2

# Single file (direct CLI; still needs warm stack locally unless cold/production flags)
cd apps/web
node playwright/with-module-aliases.cjs test src/pages/App/WalletDropdown.e2e.test.ts --workers=1

# Smoke (no Anvil; CI uses PLAYWRIGHT_PRODUCTION_BUILD=0 for setupProxy /v2 tests)
yarn workspace @uniswap/interface playwright:smoke
yarn workspace @uniswap/interface playwright:smoke:production

# Batched runs (package.json: batch2–batch4; use warm stack locally)
yarn workspace @uniswap/interface playwright:test:batch2

# Manual stack — terminal 1 (recommended local workflow)
yarn workspace @uniswap/interface playwright:e2e:stack
yarn workspace @uniswap/interface playwright:e2e:stack:wait-ready

# Or start services individually
yarn workspace @uniswap/interface playwright:e2e:anvil      # :8545
yarn workspace @uniswap/interface playwright:e2e:backend   # :4000
yarn workspace @uniswap/interface playwright:e2e:frontend  # :3000

# Diagnostics (manual stack must be listening first)
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:diagnose:stack
yarn workspace @uniswap/interface playwright:diagnose:wallet
yarn workspace @uniswap/interface playwright:diagnose

# Typecheck Playwright tsconfig only
yarn workspace @uniswap/interface typecheck:playwright
```

Monorepo shortcuts (repo root): `yarn g:playwright:e2e:frontend`, `yarn g:playwright:diagnose`.

### Skip / mode flags

| Env | Effect |
|-----|--------|
| `PLAYWRIGHT_SKIP_ANVIL=1` | No Anvil webServer (smoke) |
| `PLAYWRIGHT_SKIP_BACKEND=1` | No backend webServer |
| `PLAYWRIGHT_SKIP_WEB_SERVER=1` | No frontend webServer |
| `PLAYWRIGHT_PRODUCTION_BUILD=1` | Frontend: CRA build + Pages middleware proxy (official CI parity) |
| `PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1` | Skip inline CRA build; serve existing `build/` (pair with `playwright:build:e2e-production`) |
| `PLAYWRIGHT_PRODUCTION_BUILD=0` | Force CRA dev + setupProxy (CI setupProxy smoke) |
| `PLAYWRIGHT_REUSE_SERVERS=1` | Reuse existing :8545/:4000/:3000 if probes pass |
| `PLAYWRIGHT_REUSE_SERVERS=0` | Cold-start webServers (`playwright:test:cold`) |
| `PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP=1` | Do not kill stack listeners before run (warm reuse) |
| `PLAYWRIGHT_FORCE_E2E_STACK_CLEANUP=1` | Always run `cleanup-e2e-stack.mjs` before tests |
| `PLAYWRIGHT_WORKERS=1` | Force single worker (default on Windows) |
| `PLAYWRIGHT_BACKEND_WATCH=1` | Backend: enable nodemon watch on `src/` (like `backend` `dev`); **default is off** for long E2E suite stability |
| `PLAYWRIGHT_E2E_STACK_WAIT_READY_MS=<ms>` | **Explicit first-cold automation only** — override `wait-e2e-ready` budget (default dev 10m) |
| `SETUP_PROXY_LOG=compact\|verbose\|off` | Dev proxy access logs (`setupProxy.js`); E2E defaults to **off** in `start-frontend-e2e.mjs` |

WebServer timeouts are **fixed per frontend mode** in `resolve-e2e-urls.mjs` (production inline build 30m, pre-built serve 2m, dev 10m). They are not env-tunable — use warm stack locally or pre-build + `PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1` in CI instead of raising timeouts.

---

## Conventions (production-aligned)

### Wallet connect (production closed loop)

- **Default (including E2E bundle at `:3000`):** land **disconnected** — same as production. No silent mock connect.
- Connected-wallet specs: navbar Connect → WalletModal → mock connector (`connectMockWalletViaModal` / `gotoWithWalletAutoConnected`).
- [`PlaywrightMockWalletAutoConnect`](../src/components/Web3Provider/PlaywrightMockWalletAutoConnect.tsx) is a **no-op** (removed silent path that reconnected after Disconnect).
- Helpers: [`src/playwright/utils/walletAutoConnect.ts`](../src/playwright/utils/walletAutoConnect.ts)
  - `gotoWithWalletAutoConnected` / `gotoSwapWithManualMockConnect` — Connect → modal closed loop
  - `withPlaywrightWalletHarnessQuery` — `eagerlyConnect=false` + `featureFlagOverrideOff=embedded_wallet` + `lng=en-US`
  - Connect-entry / disconnect specs: land disconnected and assert Connect affordance explicitly

### Swap E2E

Prefer shared helpers over ad-hoc `page.goto` + selectors:

| Helper | Module | Role |
|--------|--------|------|
| `gotoSwapWithWalletAndEthBalance` | [`e2eSwapWalletHarness.ts`](../src/playwright/utils/e2eSwapWalletHarness.ts) | Connect + swap form + 10k ETH row |
| `gotoSwapPage` / `fillSwapInputAmount` / `openSwapReviewFromForm` | [`swapExecutionE2e.ts`](../src/pages/Swap/swapExecutionE2e.ts) | Navigate, quote input, open review |
| `confirmSwapReview` | same | Confirm review + **Anvil seal** + **hard Confirmed ActivityPopup gate** |
| `confirmPermit2SwapReview` / `gotoPermit2SwapPage` | [`permit2E2e.ts`](../src/pages/Swap/permit2E2e.ts) | Permit2-specific wrappers around the above |
| `clickSwapReviewAndConfirm` | `swapExecutionE2e.ts` | DOM-only Review→Confirm (role fallback); no seal |

Chain specs on shared Anvil use `testWithAnvil` from `playwright/fixtures` (cross-process lock on `:8545`).

#### Confirmed ActivityPopup + SwapLogging (production closed loop)

Success is **not** “wallet RPC + form cleared alone”. Production Interface shows Confirmed toast title **Swapped** (`TestID.ActivityPopup`) for `DEFAULT_TXN_DISMISS_MS` (10s mainnet / `L2_TXN_DISMISS_MS` on L2), then dismisses. TTS Amplitude (`SWAP_TRANSACTION_COMPLETED`) is the durable post-dismiss signal.

| Layer | Production contract | Do **not** |
|-------|---------------------|------------|
| Saga finalize | `spawn` background receipt wait when `shouldWaitForConfirmation: false` (not `fork` — parent return must not cancel finalize) | Soft-succeed on send alone |
| Toast registry | [`popupRegistry`](../src/components/Popups/registry.ts): replace same key on Confirmed remount; **queue** until lazy `AppChrome` / `PopupRenderer` listener attaches | Silent drop when listener missing; no-op on same key |
| ActivityPopup DOM | Host without Tamagui `animation` + `useMergeRefWithDomDataTestId` so `testID` → `data-testid` ([`coalesceTestIdProps`](../../packages/ui/src/utils/coalesceTestIdProps.ts)) | Assert toast via inflated timeouts or soft `if (visible)` |
| Tx lookup | `useTransaction(hash, chainId?)` by submit chain + case-insensitive hash; popup content carries `chainId` | Depend only on wallet *current* `account.chainId` |
| E2E gate | `confirmSwapReview` latches **Swapped** within `DEFAULT_TXN_DISMISS_MS` (+ small poll slack only); throws if never observed | Treat form reset without toast as success |

Spec: [`SwapLogging.e2e.test.ts`](../src/pages/Swap/SwapLogging.e2e.test.ts) — two swaps; first asserts TTS `time_to_swap*`; second asserts those props are absent. Toast hard-gate lives in `confirmSwapReview`, not optional post-dismiss soft checks.

```bash
# Terminal 1 — keep stack warm
yarn workspace @uniswap/interface playwright:e2e:stack

# Terminal 2 — after [Frontend] stack readiness OK
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test:reuse-stack --workers=1 \
  src/pages/Swap/SwapLogging.e2e.test.ts
```

#### Anvil sealing (production default)

**Rule:** match mainnet — leave Anvil automine **on** and let `confirmSwapReview` wait for txpool clear + receipts. Do **not** hand-roll `evm_mine` on a pending wallet tx while automine is on (Foundry remounts the same hash → `nonce too low` WARNs). Empty-pool `mineAnvilResilient` for time-sync / balance settle is fine.

| `mineMode` | Anvil | When | Specs |
|------------|-------|------|-------|
| **`automine` (default — omit the option)** | `evm_setAutomine(true)`; Foundry seals after `eth_sendTransaction` | Production; all swap E2E except intermediate-screens | `SwapExecution`, pre-approved Permit2, fees, batches, … |
| **`manual`** | `automine=false` + `mineAnvilResilient` (`evm_mine`) | Cypress “intermediate screens” only (assert Approval/Swap **pending** before seal) | Full Permit2 approve: `confirmPermit2SwapReview({ mineMode: 'manual' })` |

Wiring: [`anvilAutomine.ts`](../src/playwright/utils/anvilAutomine.ts), [`anvilMineResilient.ts`](../src/playwright/utils/anvilMineResilient.ts). Seal logic lives in `confirmSwapReview` (`swapExecutionE2e.ts`) — pass `mineMode` only when you need `'manual'`.

#### Permit2 (production closed loop)

Backend layers ([`UNISWAP_PRODUCTION_API_DOCUMENTATION.md`](../../UNISWAP_PRODUCTION_API_DOCUMENTATION.md) § Permit2):

1. **Quote** — `POST /v1/quote` (CLASSIC) → `permitData` (EIP-712 `PermitSingle`, spender = Universal Router).
2. **Approve** — `POST /v1/check_approval` → ERC-20 `approve(Permit2)`; frontend keeps `txRequest` on refetch 504 (`keepPreviousData`).
3. **Swap** — `POST /v1/swap` → Universal Router `PERMIT2_PERMIT` (`0x0a`) + signed permit.

| Spec path | `mineMode` |
|-----------|------------|
| Full approve + intermediate screens | `'manual'` |
| Pre-approved token + Permit2 | `'automine'` (default) |

Spec: [`Permit2.e2e.test.ts`](../src/pages/Swap/Permit2.e2e.test.ts). Helpers: [`permit2E2e.ts`](../src/pages/Swap/permit2E2e.ts).

**Local (fast iteration):** warm stack in Terminal 1, then reuse in Terminal 2:

```bash
# Terminal 1 — keep running until Ctrl+C
yarn workspace @uniswap/interface playwright:e2e:stack

# Terminal 2 — after [Frontend] stack readiness OK
yarn workspace @uniswap/interface playwright:preflight:stack
PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP=1 yarn workspace @uniswap/interface playwright:test:reuse-stack \
  src/pages/Swap/Permit2.e2e.test.ts --workers=1
```

Do **not** reuse a stack idle for a long session or after heavy quote/swap load — Anvil may **502** on `/api/rpc`. Restart Terminal 1 before Permit2 if you see RPC 502 or seal stalls.

**CI / fresh stack (official):** production build parity + cold Anvil/backend/frontend every run:

```bash
yarn workspace @uniswap/interface playwright:test:permit2
```

(`playwright:build:e2e-production` → `PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1` → Pages middleware static server → maps to `local-production-parity.yml` job `permit2-e2e`)

### UniswapX V2 live fill (Anvil reactor.execute)

Local **production closed loop** (DUTCH_V2 quote → sign → RFQ cosign → `reactor.execute` → DAI↑). Stub UI path remains in the **swap** batch (`UniswapXV2.e2e.test.ts`).

| Piece | Role |
|-------|------|
| [`start-backend-e2e.mjs`](./start-backend-e2e.mjs) | Enables `UNISWAPX_LOCAL_COSIGNER` + `UNISWAPX_LOCAL_FILL_*` against Anvil |
| [`UniswapXV2.liveFill.e2e.test.ts`](../src/pages/Swap/UniswapXV2.liveFill.e2e.test.ts) | On by default for local / warm `yarn playwright:test`; CI opt-in |
| Batch `uniswapx-live-fill` | Included in default closed-loop batches; sets `UNISWAPX_E2E_LIVE_FILL=1` |

**Local (warm stack):** included in `yarn playwright:test`. Dedicated:

```bash
# Terminal 1
yarn workspace @uniswap/interface playwright:e2e:stack

# Terminal 2 — after [Frontend] stack readiness OK
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test:uniswapx-live-fill
```

Opt out of live fill: `UNISWAPX_E2E_LIVE_FILL=0`.

### V4 LP positions (Create / Increase / Remove — production closed loop)

Mint and mutate V4 NFTs against **live Anvil + backend Connect `/v2`**, not Connect-REST fixture stubs for the mutate path.

| Spec | Role |
|------|------|
| [`CreatePosition.e2e.test.ts`](../src/pages/Pool/Positions/create/CreatePosition.e2e.test.ts) | Full-range + custom-range create |
| [`RemoveLiquidity.e2e.test.ts`](../src/pages/RemoveLiquidity/RemoveLiquidity.e2e.test.ts) | Create → detail → decrease |
| [`IncreaseLiquidity.e2e.test.ts`](../src/pages/IncreaseLiquidity/IncreaseLiquidity.e2e.test.ts) | Create → detail → increase |

Helpers (prefer these over ad-hoc flow):

| Helper | Module |
|--------|--------|
| `createEthUsdtFullRangePosition` / `createEthUsdtCustomRangePosition` | [`createPositionE2e.ts`](../src/pages/Pool/Positions/create/createPositionE2e.ts) |
| `readLatestOwnedV4TokenId` / `confirmLiquidityReview` / `readV4PoolSlot0` | [`liquidityExecutionE2e.ts`](../src/pages/Pool/liquidityExecutionE2e.ts) |
| Describe budgets | [`e2eTimeouts.ts`](../src/playwright/fixtures/e2eTimeouts.ts) — `POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS`, `LIQUIDITY_MUTATION_E2E_TIMEOUT_MS`, `POSITION_E2E_LOADING_GATE_TIMEOUT_MS` |

**Backend production path** (Anvil exclusive = `REACT_APP_LOCAL_ANVIL_FORK` + `RPC_LOCAL_NODE_EXCLUSIVE=1` from `start-backend-e2e.mjs`):

1. **Create** — Trading API create LP → PositionManager mint on Anvil.
2. **ListPositions / GetPosition** — skip Uniswap API / The Graph (never see fork state); serve from **V4 PositionManager + StateView** (`backend/src/services/listPositionsService.v4PositionManager.ts`, policy in `positionsDataSourcePolicy.ts`). Multicall3 batches `ownerOf` scans.
3. **Increase / Remove** — navigate `/positions/v4/ethereum/{tokenId}` with wallet auto-connect; detail uses **live GetPosition** (do **not** `stubGetPosition` on mutate flows). Trading API increase/decrease may still be stubbed for calldata isolation.

`Pool.e2e.test.ts` may still stub GetPosition/ListPositions for **UI-only** position-shell checks — that is separate from the mutate closed loop.

**Local (warm stack):**

```bash
# Terminal 1 — backend watch is off by default (stable long LP suites); opt in with PLAYWRIGHT_BACKEND_WATCH=1
yarn workspace @uniswap/interface playwright:e2e:stack

# Terminal 2 — after [Frontend] stack readiness OK
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test:reuse-stack --workers=1 --retries=0 \
  src/pages/Pool/Positions/create/CreatePosition.e2e.test.ts \
  src/pages/RemoveLiquidity/RemoveLiquidity.e2e.test.ts \
  src/pages/IncreaseLiquidity/IncreaseLiquidity.e2e.test.ts
```

Do **not** treat ListPositions ~10–15s `HTTP_SLOW` as “wallet fail” — that was empty subgraph wait; Anvil policy must skip indexed lookups (restart stack if backend predates the policy). Nested Anvil RPC gate deadlocks (PositionManager → StateView) are fixed via re-entrant `withAnvilE2eLocalRpcGate`.

### Feature flags (DevFlagsBox parity)

- Use **one** query param with comma-separated values:  
  `featureFlagOverrideOff=embedded_wallet,smart-wallet`
- Do **not** repeat `featureFlagOverrideOff` keys — `qs` with `parseArrays: false` keeps only the last value.
- Parsed in [`useFeatureFlagUrlOverrides`](../src/featureFlags/useFeatureFlagUrlOverrides.tsx) via `splitOverrideQueryValues`.

### Test IDs

- Use `TestID` from `uniswap/src/test/fixtures/testIDs` in specs (ESLint `no-restricted-syntax`).
- Mobile account drawer: `TestID.AccountDrawer`, `TestID.AccountDrawerOverlay` (overlay scrim click to dismiss, Cypress `root().click(15, 20)` parity).
- Tamagui: host `testID` / `data-testid` must not use `animation` on frames that need DOM ids when `"animation" in props` prevents mapping (see `coalesceTestIdProps`, `resolveHostTestableButtonFrameProps`, `AdaptiveWebModalWebBottomSheet`, `SwapFormButton`, **`ActivityPopup`** / `PopupContent`).
- Confirmed swap toast: `TestID.ActivityPopup` + title **Swapped**; close affordance `TestID.ActivityPopupCloseIcon` (non-pending only).

### Viewport

- Desktop swap/errors specs: `page.setViewportSize({ width: 1280, height: 720 })` in `beforeEach` so mobile drawer viewport does not leak.

### Embedded wallet local stub

Full-stack passkey / recovery phrase specs hit the backend `embeddedWalletLocalStub` (not Playwright route mocks). Env is split across the Playwright stack:

| Layer | Script | Relevant env |
|-------|--------|--------------|
| Backend | `start-backend-e2e.mjs` | `UNITAGS_USE_LOCAL=true`; fresh `EMBEDDED_WALLET_LOCAL_STUB_STORE_PATH` → `backend/.local/embedded-wallet-playwright-stub.json` |
| Inherited | repo `.env.defaults` | `EMBEDDED_WALLET_LOCAL_STUB=true` |
| Frontend | `start-frontend-e2e.mjs` | `API_BASE_URL_V2_OVERRIDE=/v2` (same-origin ConnectRPC) |

Specs: `GetStarted.localStub.e2e.test.ts`, `passkeyManagement.localStub.e2e.test.ts`. Shared helpers: `src/playwright/fixtures/getStartedPasskeySignupFlow.ts`, `src/playwright/utils/domClick.ts`. Agent rule: `.cursor/rules/embedded-wallet-webauthn-e2e.mdc`.

```bash
cd apps/web
yarn playwright:test passkeyManagement.localStub.e2e.test.ts --workers=1 --trace on
```

---

## Failure forensics (closed loop)

On **test failure** (Playwright `trace: retain-on-failure`):

1. **Auto** — `captureE2eFailureDiagnostics` writes  
   `.tmp/playwright/<run>/traces/e2e-failure-diagnostics-*.json`  
   (backend `/health`, `/api/config/diagnostics`, `playwrightTraceZip`, `recommendedDiagnoseCommands` including `preflight:stack` + `e2e:stack`).
2. **Auto** — `captureE2eIssueTraceOnFailure` writes in-app E2E trace snapshot JSON when available.
3. **Artifact** — `test-results/**/trace.zip` (Playwright trace).

**LP REST ring (Create / Remove / Increase):** Playwright emit for `ListPools` / `ListPositions` / `GetPosition` lands in `__liquidityE2eDiagnostics` + diary issues (`REST_LIST_*` / `REST_GET_POSITION_*`). Snapshot `restSummary` on failure forensics; matching backend diary files are `backend-request-*.json` under the same run `traces/` (ConnectRPC handlers call `recordE2eBackendTrace`). Product Amplitude (`utilities/.../telemetry/trace`) is separate and not part of this loop.

**GraphQL ring (Search / TokenProjects / balances):** Playwright Apollo link (`graphqlE2eApolloLink`) emits allowlisted ops (`SearchTokens`, `SearchTokensWeb`, `TokenProjects`, `RecentlySearchedAssets`, `PortfolioBalances`, `QuickTokenBalancesWeb`) with `x-request-id` + `GQL_*` issues/spans. Snapshot `graphqlSummary` alongside `restSummary`. Backend `/v1/graphql` writes diary traces via `recordGraphqlHttpE2eTrace` (completed/empty/failed + SearchTokensWeb SLA). Universal Search UI codes (`UNIVERSAL_SEARCH_*`) remain; product Amplitude/Datadog GraphQL links stay separate.

**Amplitude / toast / TTS ring (SwapLogging):** Product Amplitude (`sendAnalyticsEvent` → ApplicationTransport) is **not** the diary ring. For E2E localization they must dual-write:

1. **Harness** — `installAmplitudeIntercept` appends events to in-memory harness **and** `{PLAYWRIGHT_RUN_DIR}/traces/amplitude-events.jsonl` (consume does not erase diary history).
2. **Proxy** — when harness is absent, local `amplitudeProxy` under Playwright runtime writes `AMPLITUDE_PROXY_INGEST` backend diary traces (`eventTypes` + `hashes`).
3. **Issue codes** — `SWAP_CONFIRMED_TOAST_MISSING` (ActivityPopup “Swapped” miss), `SWAP_TTS_AMPLITUDE_MISSING` (expected completed event / TTS props), `SWAP_TTS_AMPLITUDE_EMITTED` (success-path marker from `logSwapFinalized`, warn-only). Correlate FE↔BE with **tx hash** when GraphQL `x-request-id` is absent. Slack `formatE2eTraceSummaryForSlack` + diary reporter surface these alongside GQL/REST/Pages.

### Multi-process `processRole` + Amplitude 2A

Official E2E uses **one** full backend listener (`BACKEND_PORT=4000`). Optional local stubs (`rpc-stub` **4001**, `connect-rpc-stub` **4002**, quote/graphql stubs) must still write into the **same** `{PLAYWRIGHT_RUN_DIR}/traces/` via `recordE2eBackendTrace` / `emitBackendHttpE2eTrace`.

| Field | Meaning |
|-------|---------|
| `processRole` | `full-backend` \| `rpc-stub` \| `connect-rpc-stub` \| `quote-stub` \| `graphql-stub` |
| `listenPort` | Process listen port |
| `pathname` / `correlationId` | Request path + `x-correlation-id` / `x-request-id` |

**Warm-stack closed loop (critical):** Terminal 1 `playwright:e2e:stack` always mints a **fresh** `test/<timestamp>/` diary via `initializeFreshPlaywrightStackRunDiary` (cleanup first, then new pointer — never re-attach a stale `.current-run-dir` from a previous stack). It sticky-binds that `PLAYWRIGHT_RUN_DIR` into Anvil/Backend/Frontend. Terminal 2 `playwright:test` / `playwright:test:reuse-stack` / `--reuse` batches **must inject that same `PLAYWRIGHT_RUN_DIR`** (pointer is the cross-terminal fallback). Warm reuse is **fail-closed**: missing diary → exit/throw; it will **not** create a second diary under Terminal 2 (that would split backend traces from FE/summary/`amplitude-events.jsonl`). If shell `PLAYWRIGHT_RUN_DIR` disagrees with `.current-run-dir`, the **pointer wins** (live stack session).

On Playwright start, `index.ts` registers `registerE2eBackendDiaryWriter(recordE2eBackendTrace)` so backend functions meta/OG diary is not a no-op. Stubs call `setBackendE2eProcessIdentity` with their role/port.

**Production CRA parity:**

```bash
yarn workspace @uniswap/interface playwright:build:e2e-production
yarn workspace @uniswap/interface playwright:smoke:production
# or: PLAYWRIGHT_PRODUCTION_BUILD=1 yarn playwright:test:production …
```

Pages static server registers the diary writer once and writes `PAGES_PROXY_*` into the shared run dir.

**Amplitude 2A (local diary only — no cloud ingest):** product path remains `setupAmplitude` → `/v1/amplitude-proxy`. Diary surfaces:

- Harness → `traces/amplitude-events.jsonl`
- Proxy → `AMPLITUDE_PROXY_INGEST` backend snapshots
- `summary.md` + Slack layout meta summarize recent `event_type`s, ingest markers, and `processRole` counts
- Helpers: `playwright/utils/backendDiaryAssert.ts` (`findBackendDiaryByIssueCode`, `readAmplitudeDiarySummary`)

FE under `REACT_APP_PLAYWRIGHT_E2E=1` injects `x-request-id` / `x-correlation-id` on Trading axios + fetch to `/api/trading`, `/api/rpc`, `/api/quote`, GraphQL, Connect `/v2` (see `createApiClient` + `e2eTraceCollector` fetch patch). Production Amplitude / `Trace.tsx` semantics are unchanged.

**Pages functions ring (middleware proxy / meta / OG):** `_middleware` + `proxyToBackend` inject `x-request-id`, return `x-e2e-proxy-*` headers, and write `PAGES_PROXY_*` diary when Playwright run-dir is available. Meta/OG/config handlers emit `CF_META_*` / `CF_OG_IMAGE_*` / `CF_CONFIG_DIAG_*`. Backend `routes/functions` mirrors meta forensics for CRA SSR. Snapshot `pagesFunctionsSummary`. Production static server (`production-pages-static-server.mjs`) uses the same proxy diary contract.

Official stack messages and failure hints: **`e2e-official-stack-flow.mjs`** (single source; used by `run-playwright-local`, `preflight`, `wait-e2e-ready`, Terminal 1 reporter).

Offline analysis (no running stack required):

```bash
# Newest failed trace.zip under test-results/
yarn workspace @uniswap/interface playwright:diagnose:trace-failure

# Explicit trace.zip or extracted .trace / .network
yarn workspace @uniswap/interface playwright:parse:trace:failure test-results/.../trace.zip
yarn workspace @uniswap/interface playwright:parse:trace:failure --json test-results/.../trace.zip

# Individual parsers
yarn workspace @uniswap/interface playwright:parse:trace:network test-results/.../trace.zip
yarn workspace @uniswap/interface playwright:parse:trace:dom test-results/.../trace.zip after@call search
yarn workspace @uniswap/interface playwright:parse:trace:dom test-results/.../trace.zip --probes after@call@124
yarn workspace @uniswap/interface playwright:parse:trace:dom test-results/.../trace.zip --compare after@call@124 after@call@130
yarn workspace @uniswap/interface playwright:parse:trace:console test-results/.../trace.zip

# Interactive trace UI
npx playwright show-trace test-results/.../trace.zip
```

Live stack (frontend must be up with `PLAYWRIGHT_E2E=1`):

```bash
yarn workspace @uniswap/interface playwright:diagnose:traces   # GET /__dev/e2e-traces
yarn workspace @uniswap/interface playwright:diagnose:stack    # Anvil → backend → frontend probes
```

Do **not** add one-off scripts under `.tmp/` — extend `trace-parse-lib.mjs` (`TRACE_DOM_PRESETS`) and the parsers above.

**DOM preset single source** (`trace-parse-lib.mjs`):

| Preset | `testIdTokens` (→ `testIdPattern`) | Used by |
|--------|-----------------------------------|---------|
| `search` | `searchbar`, `token-option`, `token-row`, `dropdown`, `choose-input` | Default failure report, `--probes`, picker debugging |
| `wallet` | `connect`, `web3`, `wallet`, `swap` | `parse-trace-dom … wallet` |

Helpers: `resolveDomPresetPattern()`, `resolveDomPresetStringProbes()`. Unit test locks `testIdTokens` ↔ `testIdPattern` parity.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|----------------|-----|
| Slow test file / `reportSlowTests` (threshold = swap page-ready) | Too many serial UI steps in one `*.e2e.test.ts`, or threshold too tight for Connect→Modal | Split like WalletDropdown / MiniPortfolio / `WalletConnection.switchNetwork*.e2e.test.ts`. Threshold is `SWAP_E2E_PAGE_READY_TIMEOUT_MS` — do **not** raise soft test timeouts. |
| `playwright:test` exits immediately with stack instructions | No warm dev stack at `/__dev/e2e-ready` | Terminal 1: `playwright:e2e:stack` until `[Frontend] stack readiness OK`; Terminal 2: `playwright:preflight:stack`, then re-run |
| Warm reuse errors: no stack run diary / refuses second diary | `.current-run-dir` missing or stale shell env without stack | Restart Terminal 1 `playwright:e2e:stack`; unset stale `PLAYWRIGHT_RUN_DIR`; do not cold-create under warm flags |
| Backend traces in diary A, summary/Amplitude in diary B | Historical bug: warm path created a new diary | Fixed by fail-closed reuse; restart stack once and use `playwright:test` / `reuse-stack` only |
| `playwright:e2e:stack` terminal never returns to prompt | **Expected** — Anvil/backend/frontend stay running until Ctrl+C | Leave Terminal 1 open; when you see `stack readiness OK`, run tests in Terminal 2 |
| `wait-e2e-ready` exits before `stack readiness OK` | First Tamagui **cold** boot (>10 min) | **Expected** — watch Terminal 1 for `stack readiness OK`, then `playwright:preflight:stack`. Do not raise default timeout; keep stack warm. |
| `DEP0060 util._extend` on stack start | Legacy `concurrently` (removed) | Use `playwright:e2e:stack` → `start-e2e-stack.mjs` (native orchestrator) |
| Frontend webServer timeout (~10 min) on cold run | Tamagui/webpack first compile | Use warm stack locally; CI: `PLAYWRIGHT_PRODUCTION_BUILD=1`; avoid timeout env overrides |
| Tests slow after first run was fast | `playwright:cleanup` or killed stack | Keep stack running; do not cleanup between local iterations |
| `ERR_CONNECTION_REFUSED` at `:3000` | Frontend not running; plain `yarn start` (no E2E bundle) | Run via warm stack or `playwright:e2e:frontend` (`REACT_APP_PLAYWRIGHT_E2E=1`) |
| `review-swap` / `swap` not found | Tamagui animation hid `testID`; or Review CTA inside collapsed Accordion | Production: `SwapFormScreenDetails.web` + `resolveHostTestableButtonFrameProps`; specs use `confirmSwapReview` / `clickSwapReviewAndConfirm` (role fallback) |
| `activity-popup` / **Swapped** never seen; pipeline timeout after `eth_sendTransaction` | Finalize cancelled (`fork`); same-key toast no-op; blank toast while parse hangs; `testID` lost to `animation`; listener not yet registered; lookup only on current wallet chain | Production: `spawn` finalize, `popupRegistry` replace + queue, provisional title / parse catch, omit animation + merge-ref on ActivityPopup, popup `chainId` + `useTransaction(hash, chainId)`; E2E: hard latch in `confirmSwapReview` within `DEFAULT_TXN_DISMISS_MS` — do **not** soft-pass on form clear |
| Open `localhost:3000` already connected / Disconnect immediately reconnects | Legacy silent `PlaywrightMockWalletAutoConnect` (removed) | Hard-refresh after FE recompile; connect only via Connect → WalletModal. Use harness helpers in specs. |
| Anvil `fork-url 不可用` / Infura 429 | Upstream RPC flaky | Restart run; Tenderly fallback in `start-anvil-e2e.mjs` |
| Anvil **502** / seal stall after long warm reuse | Stale or saturated fork RPC | Restart `playwright:e2e:stack` before Permit2; CI: `playwright:test:permit2` |
| ListPositions / GetPosition **HTTP_SLOW** (~10–15s) on Anvil LP | Subgraph / Uniswap API before on-chain PM | Anvil exclusive must skip indexed lookups (`positionsDataSourcePolicy`); restart stack with current `start-backend-e2e.mjs`; mutate specs must **not** `stubGetPosition` |
| Position page never shows Remove/Add after mint | GetPosition hung (gate nest) or empty stub | Live PM path + re-entrant Anvil gate; deep-link `/positions/v4/ethereum/{tokenId}` after `readLatestOwnedV4TokenId` |
| Remove/Increase **timeout** after Create succeeds | Describe budget starved by create + second nav | Use `LIQUIDITY_MUTATION_E2E_TIMEOUT_MS` (not default 180s test timeout) |
| Backend code change ignored mid-stack | Default no nodemon (`PLAYWRIGHT_BACKEND_WATCH` unset/`0`) | Restart Terminal 1 stack after backend edits, or set `PLAYWRIGHT_BACKEND_WATCH=1` for live reload |
| Anvil `nonce too low` / `Skipping invalid tx execution` (same hash) | Manual `evm_mine` while automine is sealing the same pending tx | Omit `mineMode` (default **`automine`**); use **`manual`** only for intermediate-screens — never remine a pending hash under automine |
| `waitForAnvilRpcReady: fetch failed` right after cold `playwright:test:permit2` | Anvil died during `prepareAnvilTestWallets` (archive fork-url); Playwright used to treat TCP :8545 as ready | Fixed: wait `http://127.0.0.1:18545/ready`; `run-anvil-fork` tries next fork-url on prepare failure |
| `prepareAnvilTestWallets failed` / `historical state ... is not available` | Upstream RPC (e.g. meowrpc) lacks archive at pinned block | Automatic failover to next fork-url; set `MAINNET_RPC_URL` / Infura archive in `.env.local` |
| `Approve and swap` click with no wallet RPC | `check_approval` 504 discarded approval calldata | Fixed in `useTokenApprovalInfo` — keep `data.approval` under refetch error; see unit test |
| `[WebServer]` duplicate lines | Windows + piped stdout | Expected; backend stderr/stdout ignored by design |
| `Force exiting Jest` / worker hang | Open handles / timers | Cancel deferred work on navigation; see lifecycle rules in repo |
| Search picker empty / token row missing | REST vs GraphQL path; stub mismatch | Check failure JSON `recommendedDiagnoseCommands`; run `playwright:diagnose:trace-failure` for network + DOM |

**Trace:** `npx playwright show-trace test-results/.../trace.zip`

**Wallet probe:** `playwright:diagnose:wallet` requires `:3000` E2E frontend (not plain `yarn start`).

---

## Related paths

| Path | Purpose |
|------|---------|
| [`playwright.config.ts`](../playwright.config.ts) | Timeouts, webServer, reporters, `baseURL` |
| [`src/playwright/fixtures/`](../src/playwright/fixtures/) | `testWithAnvil`, GraphQL route, Anvil client |
| [`src/playwright/fixtures/e2eTimeouts.ts`](../src/playwright/fixtures/e2eTimeouts.ts) | Shared timeout constants |
| [`src/pages/Swap/swapExecutionE2e.ts`](../src/pages/Swap/swapExecutionE2e.ts) | Swap review + `AnvilSwapMineMode` seal + Confirmed ActivityPopup latch |
| [`src/pages/Swap/SwapLogging.e2e.test.ts`](../src/pages/Swap/SwapLogging.e2e.test.ts) | TTS / `SWAP_TRANSACTION_COMPLETED` closed loop (requires Confirmed toast) |
| [`src/pages/Swap/permit2E2e.ts`](../src/pages/Swap/permit2E2e.ts) | Permit2 closed-loop helpers |
| [`src/components/Popups/registry.ts`](../src/components/Popups/registry.ts) | Toast replace + queue until `PopupRenderer` listener |
| [`src/components/Popups/PopupContent.tsx`](../src/components/Popups/PopupContent.tsx) | ActivityPopup host `data-testid` + provisional title |
| [`constants/misc.ts`](../src/constants/misc.ts) | `DEFAULT_TXN_DISMISS_MS` / `L2_TXN_DISMISS_MS` (production toast lifetime) |
| [`src/pages/Pool/Positions/create/createPositionE2e.ts`](../src/pages/Pool/Positions/create/createPositionE2e.ts) | V4 Create mint helpers |
| [`src/pages/Pool/liquidityExecutionE2e.ts`](../src/pages/Pool/liquidityExecutionE2e.ts) | V4 tokenId read + LP review confirm |
| [`backend/src/services/positionsDataSourcePolicy.ts`](../../backend/src/services/positionsDataSourcePolicy.ts) | Anvil skip indexed List/GetPosition; V4 tokenId on-chain first |
| [`backend/src/services/listPositionsService.v4PositionManager.ts`](../../backend/src/services/listPositionsService.v4PositionManager.ts) | PositionManager + Multicall3 + StateView |
| [`src/playwright/utils/anvilAutomine.ts`](../src/playwright/utils/anvilAutomine.ts) | `setAnvilAutomine` |
| [`src/playwright/utils/anvilMineResilient.ts`](../src/playwright/utils/anvilMineResilient.ts) | Manual / empty-pool mine |
| [`UNISWAP_PRODUCTION_API_DOCUMENTATION.md`](../../UNISWAP_PRODUCTION_API_DOCUMENTATION.md) | Quote / approval / swap + Permit2 API contract |
| [`config/jest-presets/jest/run-jest.mjs`](../../config/jest-presets/jest/run-jest.mjs) | Jest CLI (separate from Playwright) |

New E2E specs: add `*.e2e.test.ts` under `src/`; prefer existing helpers over ad-hoc `page.goto` + raw selectors. Default Anvil seal is **automine** — only pass `mineMode: 'manual'` for intermediate-screens assertions.
