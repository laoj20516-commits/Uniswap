# Trading API Services

This directory contains service implementations for Trading API endpoints.

## Services

### `swappableTokensService.ts`

Service for fetching swappable tokens for the `/v1/swappable_tokens` endpoint.

#### Features

- **Cross-chain Native Token Bridging**: When `tokenIn` is the native token (0x0000...), returns native tokens on all supported chains for bridging
- **Multi-source Data Fetching**: Prioritizes local data source, falls back to subgraph, and supplements with on-chain data
- **Caching**: Implements caching with configurable TTL to improve performance
- **Token Metadata Enrichment**: Fetches token logos, safety levels, and spam status
- **Data Validation**: Validates token data and filters invalid entries

#### Configuration

See `../config/swappableTokensConfig.ts` for configuration options.

#### Usage

```typescript
import { getSwappableTokensService } from './services/swappableTokensService.js'

const response = await getSwappableTokensService({
  tokenIn: '0x0000000000000000000000000000000000000000', // native token
  tokenInChainId: 1,
})
```

#### Data Sources Priority

1. **Local Data Source** (fastest, most reliable)

   - Fetches from `localTokens.json` via `localDataService`
   - Filters tokens by chain ID
   - Converts to subgraph format

2. **Subgraph** (fallback)

   - Queries subgraph for tokens with TVL > 0
   - Sorted by `totalValueLockedUSD` descending

3. **On-chain** (supplement)

   - Fetches missing token info (decimals, symbol, name) from chain
   - Used to supplement incomplete data from other sources

#### Response Format

```typescript
{
  requestId: string
  tokens: SwappableToken[]
}
```

Each `SwappableToken` includes:

- `address`: Token contract address
- `chainId`: Chain ID
- `decimals`: Token decimals
- `symbol`: Token symbol
- `name`: Token name
- `project`: Project information (logo, safety level, spam status)
- `isSpam`: Spam flag

#### Caching

- Cache key format: `swappableTokens:chain:first:limit:skip:0`
- Default TTL: from CacheTTL (request query `cacheTTL` overrides when provided)
- Cache is checked before fetching from data sources
- Results are cached after successful fetch

#### Error Handling

- Invalid address format returns 400 error
- Missing data is handled gracefully (null/undefined)
- On-chain queries have 3-second timeout
- Subgraph errors are logged but don't block response
