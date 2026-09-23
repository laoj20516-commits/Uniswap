# Cloudflare Cloud Functions

## Purpose

These functions utilize Cloudflare Functions to dynamically inject meta tags server-side for richer link sharing capabilities.

Search engines and social media platforms' crawlers read the initial HTML of a page to index and understand its content. These crawlers often do not execute JavaScript, meaning dynamically added client-side content, including metatags, may not be indexed or recognized. This is why we render our metatags on server-side.

However, these server-side injected metatags do not automatically update during client-side navigation managed by react-router. To address this, we implement additional client-side logic - see `src/pages/metatags.ts`. This client-side metatag management is particularly important for compatibility with features like Safari's native share, which relies on metatags like `og:url` to represent the shared page.

## Functions

Currently, there are 2 types of cloudflare functions developed

- Meta Data Injectors - Workers that inject [Open Graph](https://ogp.me/) standardized meta tags into the `header` of specific webpages.
  - Currently we support this functionality for two separate webpages: Token Detail Pages & Pool Detail Pages
  - These functions query data from GraphQL and then formats them into HTML `meta` tags to be injected
- Dynamically Generated Images - Utilizes Vercel's [Open Graph Image Generation Library](https://vercel.com/docs/concepts/functions/edge-functions/og-image-generation) to create custom thumbnails for specific webpages
  - Currently supports Token Detail Pages & Pool Detail Pages
  - These functions query data from GraphQL, and utilize `Satori` to convert HTML into a png image response which is then returned when the api is called.
  - Can be found in the `api/image` folder.

## Testing

Production closed loop (default for `yarn test:cloud` and `yarn verify:cloud-functions-parity`):

1. Jest **kills** any process listening on `:3000` (Wrangler) and `:4000` (backend GraphQL).
2. Starts **official backend** (`tsx src/index.ts` — same as `backend dev:simple`).
3. Ensures **`apps/web/build/index.html`** exists (`yarn build:production` automatically when missing; set `CLOUD_TEST_SKIP_BUILD=1` to fail fast instead).
4. Starts **Wrangler Pages** (`wrangler pages dev build` + `apps/web/wrangler.toml`) and waits for SPA shell + token meta readiness.
5. Tears down managed processes in `jest.globalTeardown.cjs`.

- **Full suite** (`yarn test:cloud`): all `functions/**` HTTP E2E against `http://127.0.0.1:3000` + GraphQL on `:4000`. Uses `--forceExit` after managed teardown.
- **Fast local iteration** (`yarn test:cloud:reuse`): sets `CLOUD_TEST_ALLOW_EXTERNAL_STACK=1` — may reuse healthy `:3000`/`:4000` if already running (non-production closed loop).
- **Utils only** (`yarn test:cloud:utils`): pure Node utils / `_middleware` unit tests — **no** `:3000` / `:4000` globalSetup. Skips `*.live.test.ts`.
- **Parity smoke** (`yarn verify:cloud-functions-parity`): same production closed loop as `test:cloud`, runs only `cloudFunctionsParity.test.ts` (also in `local-production-parity` CI).

Keep the Functions graph Worker-safe: no `UNIVERSE_CHAIN_INFO` / `ui/src/assets` PNG graph on the edge. Explore slug → GraphQL uses `uniswap/.../exploreUrlParamToGraphqlChain`; native placeholder is `uniswap/.../nativeAddress`.

Meta / OG Workers call GraphQL via `BACKEND_ORIGIN` (same as production Wrangler `[vars]`). Logs: `functions/.jest-cloud-dev-server.log`, `functions/.jest-cloud-backend.log`.

Opt-out flags (debug only):

| Variable | Effect |
|----------|--------|
| `CLOUD_TEST_ALLOW_EXTERNAL_STACK=1` | Reuse external `:3000`/`:4000`; do not kill listeners |
| `CLOUD_TEST_SKIP_BUILD=1` | Do not auto-run `build:production`; fail if `build/index.html` missing |
| `CLOUD_TEST_SKIP_BACKEND=1` | Skip backend auto-start (Meta/OG will fail) |

Manual stacks (not used by default E2E): `yarn start:cloud:test`, `yarn start:cloud:wrangler`, `yarn start:cloud` (CRA + setupProxy only — not Pages Functions).

CI: `.github/workflows/cloud-functions-e2e.yml` (utils + full `test:cloud`). WEB-5914: `127.0.0.1`, longer startup timeouts, `CLOUD_TEST_WEB_ORIGIN` pinned after Wrangler is ready.

## Failure forensics (E2E closed loop)

When `PLAYWRIGHT_E2E=1` (or `PLAYWRIGHT_RUN_DIR` is set):

1. **`_middleware` / `utils/proxyToBackend`** — ensures `x-request-id`, times the hop, adds `x-e2e-proxy-duration-ms` / `x-e2e-proxy-route` / `x-e2e-proxy-backend-origin`, writes `PAGES_PROXY_*` diary snapshots (Node/wrangler with run-dir).
2. **Meta injectors** (`explore/tokens|pools`) — emit `CF_META_*` (completed / skipped / failed).
3. **OG images** (`api/image/tokens|pools`) — emit `CF_OG_IMAGE_*` (completed / empty 404 / failed).
4. **Config diagnostics** — emit `CF_CONFIG_DIAG_*`.

Contract: `utilities/src/e2e/pagesFunctionsForensics.ts` + `recordPagesFunctionsE2eTrace.ts`. Backend Express mirror: `backend/src/routes/functions`. Amplitude / product telemetry stays separate.

See also `apps/web/playwright/README.md` → Failure forensics.

## Miscellaneous

- Caching: In order to speed up webpage requests, repeated GraphQL queries will be saved and pulled using Cloudflare's Cache API.

## Scripts

- `yarn start:cloud:test` — Wrangler Pages on existing `build/` (`--port=3000`). What `yarn test:cloud` auto-starts.
- `yarn start:cloud:static` — production build then same Wrangler stack.
- `yarn start:cloud:wrangler` — CRA on `:3001` + Wrangler proxy/functions on `:3000` (interactive local edge).
- `yarn start:cloud` — CRA only on `:3000` with `setupProxy` (backend SSR meta mirror; not Pages Functions).
- `yarn test:cloud` / `yarn test:cloud:reuse` / `yarn test:cloud:utils` / `yarn verify:cloud-functions-parity` — see **Testing** above.

  ## Additional Documents

  - [Open Graph Protocol](https://ogp.me/)
  - [Open Graph Image Generation](https://vercel.com/docs/concepts/functions/edge-functions/og-image-generation)
  - [Cloudflare Workers](https://developers.cloudflare.com/workers/)
  - [HTML Rewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/)
  - [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
