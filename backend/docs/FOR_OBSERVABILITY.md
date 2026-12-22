# FOR API observability

Backend `/api/for/*` (Fiat On-Ramp) mirrors the **routing-api** CloudWatch dashboard pattern: factories emit widgets; handlers emit metrics.

## Endpoints vs routing-api

| Backend FOR path | routing-api analogue | Notes |
|------------------|----------------------|-------|
| `Quote` | `GET_QUOTE_*` quote metrics | Proxied to Cloudflare FOR gateway when stub off |
| `TransferServiceProviders` | N/A (FOR-specific) | May return embedded `widgetUrl` (WEB-4417) |
| `WidgetUrl` / `TransferWidgetUrl` / `OffRampWidgetUrl` | N/A | Returns `{ id, widgetUrl }` checkout URL |
| `Transaction` | N/A | Poll session; gateway when stub off |
| `GetCountry` / `Supported*` | N/A | Local metadata when `FOR_USE_LOCAL` |

routing-api **RpcProvidersWidgetsFactory** tracks `RPC_{Provider}_{chainId}_{method}_{SUCCESS|FAILURE}`.

Backend **ForApiWidgetsFactory** tracks `FOR_{Path}_{SUCCESS|FAILURE|LOCAL_STUB|VALIDATION_FAILED}` with dimension `Service=BackendFOR`, namespace `Uniswap` (configurable).

## Metrics (Prometheus)

When `ENABLE_METRICS=true` (see `config.metrics.enabled`):

- `for_api_requests_total{path, outcome, status_code}`
- `for_api_request_duration_seconds{path, outcome}`

Scrape `GET /metrics` on the backend.

## Metrics (CloudWatch EMF)

Set `FOR_CLOUDWATCH_EMF_ENABLED=true` to log Embedded Metric Format JSON (ingested from CloudWatch Logs).

Metric names match dashboard widgets in `backend/src/dashboards/for-api-widgets-factory.ts`.

## Handler factory

`ForHandlersFactory` registers handlers in order (like `WidgetsFactory.generateWidgets()`):

1. Local stubs (`FOR_*_LOCAL_STUB` env flags)
2. `Transaction` (validate `sessionId`; optional stub)
3. `OffRampTransferDetails`
4. Local metadata (`FOR_USE_LOCAL`)
5. Gateway forward (`postToForGateway` + API key injection; optional auto fallback)

Source: `backend/src/routes/for/handlers/forHandlersFactory.ts`.

## Local stubs and `widgetUrl`

| Env | Default (`.env.defaults`) | Effect |
|-----|-------------------------|--------|
| `FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB` | `false` | Real gateway providers |
| `FOR_TRANSACTION_LOCAL_STUB` | `false` | Real transaction polling |
| `FOR_TRANSFER_WIDGET_URL_LOCAL_STUB` | `false` | Real transfer widget URL |
| `FOR_LOCAL_STUB_WIDGET_URL` | `http://127.0.0.1:3000/buy` | Used only when a stub **is** enabled (parity with production `/buy` redirect) |
| `FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL` | `http://127.0.0.1:3000/sell` | Optional off-ramp stub override |
| `FOR_GATEWAY_AUTO_FALLBACK` | `true` (dev, no `UNISWAP_API_KEY`) | On gateway 404/409/5xx, serve validated local stubs for Quote / TransferServiceProviders / Widget* |
| `UNISWAP_API_KEY` | empty in `.env.defaults` | **Production:** set in ECS Secrets; backend injects `X-API-KEY` when the client omits it |

Stubs no longer use `example.com`; they point at the local app origin.

**Transaction polling:** upstream `404` (session not registered yet) is normalized to **HTTP 200** `{}` per `FOR_API_CONTRACT.md` §11 — clients must not treat pending sessions as hard errors.

## Dashboard CDK (`@uniswap/backend-infra`)

Standalone CDK app under **`backend/infra/`** (not routing-api):

| Piece | Path |
|-------|------|
| App entry | `backend/infra/bin/app.ts` |
| Dashboard stack | `backend/infra/bin/stacks/backend-dashboard-stack.ts` |
| ECS Fargate + ALB | `backend/infra/bin/stacks/backend-service-stack.ts` (`-c deployService=true`) |
| Widget factory (CDK) | `backend/infra/lib/dashboards/for-api-widgets-factory.ts` |
| Docs | `backend/infra/README.md` |

```bash
yarn workspace @uniswap/backend-infra deploy:dashboard
# Service + Secrets + Cloudflare origin — see backend/infra/README.md
yarn workspace @uniswap/backend-infra cdk deploy BackendServiceStack \
  -c deployService=true -c createBackendSecret=true \
  -c dnsMode=cloudflare -c apiHostname=api.example.com -c certificateArn=<acm-arn>
```

Metrics: namespace `Uniswap`, dimension `Service=BackendFOR` via `FOR_CLOUDWATCH_EMF_ENABLED=true` on ECS tasks.

## Closed loop (dev)

1. **Without** `UNISWAP_API_KEY`: keep `FOR_GATEWAY_AUTO_FALLBACK=true` (default) — Buy/transfer lists use gateway auto-fallback stubs; Transaction polling returns 200 `{}` instead of 404 noise.
2. **With** a real key: set `UNISWAP_API_KEY` in `.env`, `FOR_GATEWAY_AUTO_FALLBACK=false` → traffic hits `for.interface.gateway.uniswap.org` (production parity).
3. `ENABLE_METRICS=true` → hit `/api/for/Quote`, inspect `for_api_requests_total` on `GET /metrics`.
4. Optional `FOR_CLOUDWATCH_EMF_ENABLED=true` → verify EMF log lines in backend logs.
5. Deploy `yarn workspace @uniswap/backend-infra deploy:dashboard` (and `deploy:service` for ECS).
6. Tests: `yarn workspace backend test:for-integration`; `yarn workspace @uniswap/backend-infra` unit test in `infra/test/for-api-widgets-factory.test.ts`.
