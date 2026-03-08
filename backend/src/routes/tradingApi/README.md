# Trading API Endpoints

This directory contains **auto-generated** endpoint handlers that match the Trading API OpenAPI schema exactly.

## Auto-Generation

The endpoints in `index.ts` are automatically generated from the Trading API OpenAPI schema (`packages/uniswap/src/data/tradingApi/api.json`).

### Regenerating Endpoints

After updating the Trading API schema:

```bash
# 1. Regenerate Trading API types
cd packages/uniswap && yarn tradingapi:generate

# 2. Generate endpoint handlers
cd ../../server && yarn generate:trading-api-endpoints
```

Or use the npm script:

```bash
yarn generate:trading-api-endpoints
```

## Generated Endpoints

The script generates handlers for all endpoints defined in the OpenAPI schema:

- **Quote & Swap**: `/v1/quote`, `/v1/swap`, `/v1/swap_5792`, `/v1/swap_7702`
- **Orders**: `/v1/order`, `/v1/orders`
- **Tokens**: `/v1/swappable_tokens`
- **Approval**: `/v1/check_approval`
- **Send**: `/v1/send`
- **Liquidity (LP)**: `/v1/lp/*` (create, increase, decrease, claim, migrate, approve, claim_rewards)
- **Wallet**: `/v1/wallet/*` (encode_7702, check_delegation)
- **Limit Orders**: `/v1/limit_order_quote`

## Implementation Workflow

### 1. Review Generated Handlers

Each handler includes:

- Type-safe request/response types
- Parameter extraction (query, path, body)
- Basic validation skeleton
- Error handling structure
- TODO comments for implementation

### 2. Implement Business Logic

Replace the `// TODO: Implement endpoint logic` section with actual implementation:

```typescript
// Example: /v1/swappable_tokens
router.get('/v1/swappable_tokens', async (req: Request, res: Response) => {
  // ... parameter extraction ...
  
  // Implement your logic
  const tokens = await fetchSwappableTokens(tokenIn, chainId);
  
  const response: GetSwappableTokensResponse = {
    requestId: `req_${getCurrentTimestamp()}`,  // 使用 time-helpers
    tokens: tokens,
  };
  
  res.json(response);
});
```

### 3. Add Request/Response Validation

Use the validation utilities from `../../utils/validateTradingApiResponse.ts`:

```typescript
import { safeValidateGetSwappableTokensResponse } from '../../utils/validateTradingApiResponse.js';

// Validate response before sending
if (process.env.NODE_ENV === 'development' || process.env.VALIDATE_RESPONSES === 'true') {
  const validation = safeValidateGetSwappableTokensResponse(response);
  if (!validation.success) {
    logger.error('Response validation failed:', validation.error);
  }
}
```

### 4. Register Router

Add the router to `server/src/index.ts`:

```typescript
import tradingApiRouter from './routes/tradingApi/index.js';

// Register Trading API endpoints
app.use('/api/proxy/v1', tradingApiRouter);
```

## Type Safety

All endpoints use TypeScript types imported from the generated Trading API types:

- Request types: `QuoteRequest`, `CreateSwapRequest`, `OrderRequest`, etc.
- Response types: `QuoteResponse`, `CreateSwapResponse`, `GetSwappableTokensResponse`, etc.

These types are automatically synced with the OpenAPI schema, ensuring complete type safety.

## Benefits

1. **Automatic Matching**: Endpoints match the OpenAPI schema exactly
2. **Type Safety**: Full TypeScript type checking for requests and responses
3. **Consistency**: All endpoints follow the same structure and error handling
4. **Maintainability**: Regenerate when schema changes
5. **Validation Ready**: Built-in structure for adding request/response validation

## Notes

- ⚠️ **DO NOT EDIT** `index.ts` manually - it will be overwritten on regeneration
- Implement business logic in separate service files if needed
- Use the validation utilities to ensure responses match the schema
- Add custom error handling as needed for your use case
