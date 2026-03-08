# Type Definitions

This directory contains type definitions and validation utilities for the backend to ensure type safety and consistency between frontend and backend.

## Files

- `index.ts` - **Unified type exports** - Centralized export point for all types (recommended import source)
- `tradingApi.ts` - **AUTO-GENERATED** Type definitions matching the Trading API OpenAPI schema
- `graphql.ts` - **AUTO-GENERATED** GraphQL type definitions
- `dataSource.types.ts` - Data source structure type definitions
- `graphql.resolvers.ts` - GraphQL resolver type definitions
- `graphql.inputs.ts` - GraphQL input type definitions
- `connectrpc.ts` - ConnectRPC type definitions
- `../utils/validateTradingApiResponse.ts` - Runtime validation using Zod

## Unified Type Imports

**Recommended**: Import types from the unified export file `types/index.ts`:

```typescript
// Import enums and types from unified export
import { Chain, ChainId, SafetyLevel } from '../types/index.js'
import type {
  GetSwappableTokensResponse,
  SwappableToken,
  LocalTokenDataSource,
} from '../types/index.js'
```

This provides:

- **Consistency**: All types imported from one place
- **Easier refactoring**: Change import paths in one file
- **Better organization**: Clear separation of types vs. implementation

## Auto-Generation

The `tradingApi.ts` file is **automatically generated** from the generated Trading API types in `packages/uniswap/src/data/tradingApi/__generated__/models/`.

### Regenerating Types

After updating the Trading API schema:

```bash
# 1. Regenerate Trading API types
cd packages/uniswap && yarn tradingapi:generate

# 2. Sync types to server
cd ../../server && yarn sync:trading-api-types
```

Or use the npm script:

```bash
yarn sync:trading-api-types
```

The script automatically:

- Imports types from generated Trading API types
- Re-exports them with proper type annotations
- Adds helper types like `SwappableToken`
- Uses `@ts-expect-error` to bypass TypeScript rootDir constraints while maintaining type safety

## Usage Type Definitions

Import types from `types/tradingApi.ts`:

```typescript
import type { 
  GetSwappableTokensResponse, 
  SwappableToken, 
  TokenProject,
  SafetyLevel 
} from '../types/tradingApi.js';
```

### Response Validation

Use the validation utilities to ensure responses match the OpenAPI schema:

```typescript
import { 
  validateGetSwappableTokensResponse,
  safeValidateGetSwappableTokensResponse 
} from '../utils/validateTradingApiResponse.js';

// Strict validation (throws on error)
const validated = validateGetSwappableTokensResponse(response);

// Safe validation (returns result object)
const result = safeValidateGetSwappableTokensResponse(response);
if (result.success) {
  // Use result.data
} else {
  // Handle result.error
}
```

### Example in Route Handler

```typescript
router.get('/v1/swappable_tokens', async (req, res) => {
  // ... fetch data ...
  
  const response: GetSwappableTokensResponse = {
    requestId: `req_${getCurrentTimestamp()}`,  // 使用 time-helpers
    tokens: formattedTokens,
  };

  // Validate in development or when VALIDATE_RESPONSES=true
  if (process.env.NODE_ENV === 'development' || process.env.VALIDATE_RESPONSES === 'true') {
    const validation = safeValidateGetSwappableTokensResponse(response);
    if (!validation.success) {
      logger.error('Response validation failed:', validation.error);
    }
  }

  res.json(response);
});
```

## Environment Variables

- `VALIDATE_RESPONSES=true` - Enable response validation in production (default: disabled)
- Validation is always enabled in development mode

## Auto-Generated Endpoints

In addition to type definitions, endpoint handlers are also auto-generated from the OpenAPI schema.

### Generating Endpoints

After updating the Trading API schema:

```bash
# 1. Regenerate Trading API types
cd packages/uniswap && yarn tradingapi:generate

# 2. Generate endpoint handlers
cd ../../backend && yarn generate:trading-api-endpoints
```

This generates endpoint handlers in `backend/src/routes/tradingApi/index.ts` that:

- Match the OpenAPI schema exactly
- Include type-safe request/response handling
- Include parameter extraction (query, path, body)
- Include error handling structure
- Include TODO comments for implementation

See `backend/src/routes/tradingApi/README.md` for more details.

## Benefits

1. **Type Safety**: TypeScript ensures compile-time type checking
2. **Runtime Validation**: Zod validates responses at runtime to catch schema mismatches
3. **Consistency**: Types match the OpenAPI schema exactly
4. **Maintainability**: Changes to the schema can be reflected in types and validation
5. **Auto-Generated Endpoints**: Endpoint handlers are automatically generated from the schema
