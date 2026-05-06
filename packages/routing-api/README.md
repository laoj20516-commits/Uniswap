# Uniswap Routing API

This repository contains routing API for the Uniswap V3 protocol.

It deploys an API to AWS that uses @uniswap/smart-order-router to search for the most efficient way to swap token A for token B.

## Development

To develop on the Routing API you must have an AWS account where you can deploy your API for testing.

### Deploying the API

The best way to develop and test the API is to deploy your own instance to AWS.

1. Install and configure [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/install-cliv2.html) and [AWS CDK V1](https://docs.aws.amazon.com/cdk/latest/guide/getting_started.html).
2. Configure **`my-uniswap-interface-main/.env.defaults`** at the monorepo root (routing-api uses the repo-wide `scripts/resolve-repo-env-defaults.cjs` via `packages/routing-api/scripts/resolve-repo-env-defaults.cjs` re-export; no `.env` / `.env.local` / `packages/routing-api/.env.test`). Example keys:
   ```
   THROTTLE_PER_FIVE_MINS = '' # Optional
   WEB3_RPC_{CHAIN ID} = { RPC Provider}
   # RPC Providers must be set for the following CHAIN IDs:
   # MAINNET = 1
   # ROPSTEN = 3
   # RINKEBY = 4
   # GOERLI = 5
   # KOVAN = 42
   # OPTIMISM = 10
   # OPTIMISTIC_KOVAN = 69
   # ARBITRUM_ONE = 42161
   # ARBITRUM_RINKEBY = 421611
   # POLYGON = 137
   # POLYGON_MUMBAI = 80001
   # BNB = 56
   # BASE = 8453
   # BLAST = 81457
   # ZORA = 7777777
   # ZKSYNC = 324
   TENDERLY_USER = '' # For enabling Tenderly simulations
   TENDERLY_PROJECT = '' # For enabling Tenderly simulations
   TENDERLY_ACCESS_KEY = '' # For enabling Tenderly simulations
   TENDERLY_NODE_API_KEY = '' # For enabling Tenderly node-level RPC access
   ALCHEMY_QUERY_KEY = '' # For Alchemy subgraph query access
   ALCHEMY_QUERY_KEY_2 = '' # For Alchemy subgraph query access
   GQL_URL = '' # The GraphQL endpoint url, for Uniswap graphql query access
   GQL_H_ORGN = '' # The GraphQL header origin, for Uniswap graphql query access
   ```
3. Install and build the package
   ```
   npm install && npm run build
   ```
   After the three TypeChain “Successfully generated … typings!” lines, **`tsc` runs with little or no output** until it finishes (often minutes on a large tree). That is normal, not a hang.
4. To deploy the API run:
   ```
   cdk deploy RoutingAPIStack
   ```
   This will deploy to the default account your AWS CLI is configured for. Once complete it will output something like:
   ```
   RoutingAPIStack.Url = https://...
   ```
   You can then try it out:
   ```
   curl --request GET '<INSERT_YOUR_URL_HERE>/quote?tokenInAddress=0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2&tokenInChainId=1&tokenOutAddress=0x1f9840a85d5af5bf1d1762f925bdaddc4201f984&tokenOutChainId=1&amount=100&type=exactIn'
   ```

### Resilience & observability (optional env)

These variables tune **Tenderly HTTP timeouts**, **per-RPC failover** across healthy providers in the RPC gateway, and **HTTP headers** on successful `/quote` responses (route cache hit/miss, gas-estimate mode, short `Cache-Control` when a cached route is used).

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `TENDERLY_HTTP_TIMEOUT_MS` | `2500` | Axios timeout (ms) for Tenderly simulation API calls. Clamped to 1000–120000. |
| `RPC_GATEWAY_CALL_FAILOVER_ENABLED` | (off) | Set to `1` or `true` to retry a failed JSON-RPC call on another **healthy** endpoint for the same chain (session binding is cleared on failure). |
| `RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS` | `3` | Max providers to try per call (capped by the number of configured providers, max 8). |
| `ROUTING_API_QUOTE_RESILIENCE_HEADERS` | `true` | Set to `0` or `false` to disable extra headers on 200 quote responses. |
| `ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC` | `5` | When the quote used a cached route (`hitsCachedRoutes`), sets `Cache-Control: private, max-age=…, stale-while-revalidate=2`. Use `0` for `private, no-store` even on cache hit. |
| `ROUTING_API_SIMULATE_DECOMMISSION` | (off) | Set to `1` on the **Lambda / API** environment so the root quote handler ([`lib/handlers/index.ts`](lib/handlers/index.ts)) randomly returns **HTTP 500** with body `errorCode: 'DECOMMISSIONED'` (migration or client-resilience drills). **Default is off** — without this, quotes behave normally. Clients may send header **`x-disable-decommission-failure`** to bypass the simulated failure when the env flag is on. |

Successful quotes may include:

- `X-Routing-Route-Cache`: `HIT` or `MISS`
- `X-Routing-Gas-Estimate-Mode`: `TENDERLY`, `TENDERLY_DEGRADED`, or `HEURISTIC`
- `X-Routing-Simulation-Status`: same string as the JSON body `simulationStatus`

**Note:** Dynamo-backed route caching and CloudWatch-driven provider health (fallback Lambda) already exist; the above adds **call-level** failover and **client-visible** cache/simulation hints.

When `RPC_GATEWAY_CALL_FAILOVER_ENABLED` is on, Bunyan logs include `metric: 'RPC_GATEWAY_CALL_FAILOVER_RETRY'` (warn) or `'RPC_GATEWAY_CALL_FAILOVER_EXHAUSTED'` (error) for log-based metrics / alarms.

### CDK / CodePipeline + Secrets Manager

`bin/stacks/routing-lambda-stack.ts` injects the same variables into **both** `CachingRoutingLambda` and `RoutingLambda2` via `buildRoutingResilienceLambdaEnvironment` (`bin/util/routingResilienceLambdaEnv.ts`).

| Lambda env var | Secret | JSON key |
| -------------- | ------ | -------- |
| `TENDERLY_HTTP_TIMEOUT_MS` | Tenderly API secret (`tenderlyCreds` in `bin/app.ts`) | `tenderly-http-timeout-ms` |
| `RPC_GATEWAY_CALL_FAILOVER_ENABLED` | `RoutingApiNewSecrets` | `RPC_GATEWAY_CALL_FAILOVER_ENABLED` |
| `RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS` | `RoutingApiNewSecrets` | `RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS` |
| `ROUTING_API_QUOTE_RESILIENCE_HEADERS` | `RoutingApiNewSecrets` | `ROUTING_API_QUOTE_RESILIENCE_HEADERS` |
| `ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC` | `RoutingApiNewSecrets` | `ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC` |

**Deploy requirement:** add the keys above to the corresponding secrets **before** the stack deploys; CloudFormation `{{resolve:secretsmanager:...}}` references fail if a JSON key is missing.

**Production secret JSON templates** (flat key/value shapes for AWS Secrets Manager; fill empty strings in AWS only—do not commit real credentials):

- [`bin/cdk/secrets/production.tenderly-api.json`](bin/cdk/secrets/production.tenderly-api.json) — keys read by `TenderlyCreds` in [`bin/app.ts`](bin/app.ts) (`tenderly-user`, `tenderly-project`, `tenderly-access-key`, `tenderly-node-api-key`, `tenderly-http-timeout-ms`).
- [`bin/cdk/secrets/production.RoutingApiNewSecrets.json`](bin/cdk/secrets/production.RoutingApiNewSecrets.json) — **every** `secretValueFromJson` key used for `RoutingApiNewSecrets` in `bin/app.ts` (Graph/Goldsky/Uni + routing-resilience). Resilience keys use the recommended string values; all other values are `""` until set in Secrets Manager.

**Local `cdk deploy RoutingAPIStack`:** set the same names in **repo root `.env.defaults`** (optional — omitted keys use runtime defaults in `lib/util/routingApiResilienceConfig.ts`).

### Tenderly Simulation

1. To get a more accurate estimate of the transaction's gas cost, request a tenderly simulation along with the swap. This is done by setting the optional query param "simulateFromAddress". For example:

```
curl --request GET '<INSERT_YOUR_URL_HERE>/quote?tokenInAddress=<0x...>&simulateFromAddress=<FROM_ADDRESS>&...'
```

2. Tenderly simulates the transaction and returns to us the simulated gasLimit as 'gasUseEstimate'. We use this gasLimit to update all our gas estimate heuristics. In the response body, the

```
{'gasUseEstimate':string, 'gasUseEstimateQuote':string, 'quoteGasAdjusted':string, and 'gasUseEstimateUSD':string}
```

fields will be updated/calculated using tenderly gasLimit estimate. These fields are already present even without Tenderly simulation, however in that case they are simply heuristics. The Tenderly gas estimates will be more accurate.

3. If the simulation fails, there will be one more field present in the response body: 'simulationError'. If this field is set and it is set to true, that means the Tenderly Simulation failed. The

```
{'gasUseEstimate':string, 'gasUseEstimateQuote':string, 'quoteGasAdjusted':string, and 'gasUseEstimateUSD':string}
```

fields will still be included, however they will be heuristics rather then Tenderly estimates. These heuristic values are not reliable for sending transactions on chain.

### Testing

#### Unit Tests

Unit tests are invoked by running `npm run test:unit` in the root directory. A 'watch' mode is also supported by running `npm run test:unit:watch`.

#### Integration Tests

Integration tests run against a local DynamoDB node deployed using [dynamodb-local](https://github.com/rynop/dynamodb-local). Note that JDK 8 is a dependency of this package. Invoke the integration tests by running `npm run test:integ` in the root directory.

#### End-to-end Tests

The end-to-end tests fetch quotes from your deployed API, then execute the swaps on a Hardhat mainnet fork.

1. Deploy your test API, then point E2E at it. **`loadTestEnv.cjs`** loads **only** repo root **`.env.defaults`** (see `scripts/resolve-repo-env-defaults.cjs`).

   - **`UNISWAP_ROUTING_API`** (or alias **`ROUTING_API_BASE_URL`**): base URL of the Routing API (must end with a path segment that works with `... + 'quote'` in tests — usually include a trailing `/`).
   - **`ARCHIVE_NODE_RPC`**: optional if you already have mainnet RPC vars in `.env.defaults`. It is **auto-filled** from, in order: `GRAPH_NODE_MAINNET_RPC_URL`, `REACT_APP_ALCHEMY_ETHEREUM_RPC`, `GRAPH_NODE_MAINNET_RPC_FALLBACK`, `REACT_APP_MAINNET_RPC_URL`, `REACT_APP_PUBLIC_RPC_URL`, `REACT_APP_RPC_URL`, `REACT_APP_INFURA_URL`, `REACT_APP_RPC_URL_1`, or `https://mainnet.infura.io/v3/<INFURA_KEY|REACT_APP_INFURA_KEY>`.
   - **`UNICORN_SECRET`**: **not** derived from Infura/Alchemy. Set it in `.env.defaults`, or set **`UNICORN_SYNC_AWS=true`** there and run **`yarn test:e2e:auto`** (or rely on the same flag) so the value is fetched from AWS Secrets Manager (`debug-config-unicorn-key`). E2E sends `unicornSecret` on `/quote`; it must match the API’s `UNICORN_SECRET`.

   ```
   UNISWAP_ROUTING_API='https://.../'
   # ARCHIVE_NODE_RPC='...'   # optional when Alchemy/Infura keys exist in .env.defaults
   # UNICORN_SECRET='...'     # optional when UNICORN_SYNC_AWS + aws CLI
   ```

2. Run the tests with:
   ```
   npm run test:e2e
   ```

3. **Automatic unicorn secret (AWS-aligned):** If `UNICORN_SECRET` is unset in `.env.defaults` but `UNICORN_SYNC_AWS=true` is set there and the AWS CLI is configured, `loadTestEnv.cjs` fetches the same value as production Lambdas from Secrets Manager key `debug-config-unicorn-key`. **`yarn test:e2e:auto`** sets `UNICORN_SYNC_AWS=true` for that run only (still add the flag to `.env.defaults` if you want it without the script). Override the secret ARN with `UNICORN_AWS_SECRET_ARN` if your account differs from the default in `bin/app.ts`.
