# Explore Stats Service Configuration

## Overview

The Explore Stats Service provides top pools and tokens statistics for the `/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats` endpoint.

## Configuration

### Environment Variables

```bash
# Pool limits
EXPLORE_STATS_DEFAULT_POOL_LIMIT=50
EXPLORE_STATS_MAX_POOL_LIMIT=200

# Token limits
EXPLORE_STATS_DEFAULT_TOKEN_LIMIT=100
EXPLORE_STATS_MAX_TOKEN_LIMIT=500

# Caching
EXPLORE_STATS_ENABLE_CACHE=true
EXPLORE_STATS_CACHE_TTL=1800000  # 30 minutes in milliseconds

# Validation and logging
EXPLORE_STATS_ENABLE_VALIDATION=true
EXPLORE_STATS_ENABLE_DETAILED_LOGGING=false

# Sorting options
EXPLORE_STATS_SORT_POOLS_BY_TVL=true  # true = TVL, false = volume
EXPLORE_STATS_SORT_TOKENS_BY_VOLUME=true  # true = volume, false = market cap

# Response options
EXPLORE_STATS_INCLUDE_TOKEN_STATS=true
EXPLORE_STATS_INCLUDE_POOL_STATS=true

# Filtering options
EXPLORE_STATS_FILTER_TESTNETS=true
EXPLORE_STATS_FILTER_SPAM_TOKENS=true
```

## Response Structure

The service returns an `ExploreStatsResponse` with the following structure:

```json
{
  "stats": {
    "poolStats": [],        // All versions combined
    "poolStatsV2": [],      // V2 pools only
    "poolStatsV3": [],      // V3 pools only
    "poolStatsV4": [],      // V4 pools only
    "tokenStats": []        // Top tokens
  }
}
```

## Pool Stats

Each pool stat includes:

- `id`: Pool identifier
- `chain`: Chain enum
- `address`: Pool contract address (V2/V3) or poolId (V4)
- `protocolVersion`: 'V2', 'V3', or 'V4'
- `totalLiquidity`: TVL in USD (Amount object)
- `volume1Day`: 24-hour volume in USD (Amount object)
- `volume30Day`: 30-day volume in USD (Amount object)
- `txCount`: Transaction count
- `token0`: Token 0 information
- `token1`: Token 1 information
- `feeTier`: Fee tier (V3/V4 only)
- `hook`: Hook information (V4 only)
- `poolId`: Pool ID (V4 only)

## Token Stats

Each token stat includes:

- `id`: Token identifier
- `chain`: Chain enum
- `address`: Token contract address
- `symbol`: Token symbol
- `name`: Token name
- `decimals`: Token decimals
- `price`: Price in USD (Amount object)
- `volume1Day`: 24-hour volume in USD (Amount object)
- `volume1Hour`: 1-hour volume in USD (Amount object)
- `volume1Week`: 7-day volume in USD (Amount object)
- `volume1Month`: 30-day volume in USD (Amount object)
- `volume1Year`: 365-day volume in USD (Amount object)
- `pricePercentChange1Day`: 24-hour price change percentage
- `pricePercentChange1Hour`: 1-hour price change percentage
- `fullyDilutedValuation`: FDV in USD (Amount object)
- `logoUrl`: Proxied logo URL
- `project`: Token project information

## Sorting Logic

### Pools

- **By TVL (default)**: Sorted by `totalLiquidity.value` descending
- **By Volume**: Sorted by `volume1Day.value` descending

### Tokens

- **By Volume (default)**: Primary sort by `volume1Day` descending, secondary by TVL, tertiary by symbol
- **By Market Cap**: Sorted by `fullyDilutedValuation.value` descending

## Data Sources

1. **Pool Data**: Fetched from `localPools.json` via `localDataService`
2. **Token Data**: Fetched from `localTokens.json` via `localDataService`
3. **Token Logos**: Fetched from `tokenProjectService` (batch fetching for performance)
4. **Token Project Data**: Fetched from `tokenProjectService` for additional metadata

## Performance Optimizations

1. **Caching**: Responses are cached for 30 minutes (configurable)
2. **Batch Fetching**: Token project data (logos) are fetched in batches
3. **Parallel Processing**: Pools and tokens are processed in parallel where possible
4. **Data Filtering**: Invalid data (NaN, zero values) is filtered out early

## Usage

The service is automatically called by the ConnectRPC endpoint handler:

```http
POST /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
```

Request body:

```json
{
  "chainId": "1"
}
```

Response:

```json
{
  "stats": {
    "poolStats": [],
    "poolStatsV2": [],
    "poolStatsV3": [],
    "poolStatsV4": [],
    "tokenStats": []
  }
}
```

## Error Handling

- Invalid chain IDs return empty response (no error)
- Missing data fields are handled gracefully (null/undefined)
- Validation errors are logged but don't block response
- Cache failures fall back to fresh data fetch
