# 原生代币 address: null 前后端实现检查

## 〇、规范类型定义（单一来源）

**文件**：`packages/uniswap/src/data/graphql/uniswap-data-api/fragments.ts`

```typescript
export type TokenQueryVariables = {
  address: string | null   // 原生 ETH 为 null
  chain: string            // GraphQL Chain 枚举值
}
```

后端通过 `backend/src/types/graphql.queries.ts` 导入并 re-export `TokenQueryVariables`，所有 token(chain, address) 相关逻辑必须使用此名称与类型，不自行定义。

---

## 一、前端 → GraphQL 请求

### 1. 前端发送逻辑

**文件**：`packages/uniswap/src/utils/currencyId.ts`、`packages/uniswap/src/data/graphql/uniswap-data-api/fragments.ts`

```typescript
// currencyIdToGraphQLAddress: 原生代币返回 null（Polygon/Celo 除外）
export function currencyIdToGraphQLAddress(_currencyId?: string): string | null {
  // ...
  if (isNativeCurrencyAddress(chainId, address) && !isPolygonChain(chainId) && !isCeloChain(chainId)) {
    return null  // ETH/Mainnet 等 → null
  }
  return address.toLowerCase()  // Polygon/Celo 原生等 → 实际地址
}
```

**约定**：

| 链         | 原生代币 GraphQL address |
|------------|---------------------------|
| Ethereum   | `null`                    |
| Polygon    | 实际原生地址字符串        |
| Celo       | 实际原生地址字符串        |
| 其他 EVM   | `null`                    |

### 2. fragments.ts 透传

```typescript
function currencyIdToGraphQLTokenVariables(currencyId: string) {
  const address = currencyIdToGraphQLAddress(currencyId)  // native ETH → null
  return { address, chain: toGraphQLChain(chainId) }
}
```

---

## 二、后端处理链路

### 1. QueryResolver.token 入口

**文件**：`backend/src/graphql/resolvers/QueryResolver.ts` (2460-2467)

```typescript
const { chain, address } = params  // address 可能为 null
const resolved = AddressValidator.resolveGraphQLTokenAddress(validatedChain, address ?? undefined)
const isNativeToken = resolved.isNative
const frontendAddress = resolved.addressForLookup  // 内部查找用
```

### 2. resolveGraphQLTokenAddress

**文件**：`backend/src/graphql/utils/validation.ts` (811-834)

```typescript
export function resolveGraphQLTokenAddress(chain, address: Maybe<string>) {
  // null/undefined/'' → 视为原生
  const empty = !address || (typeof address === 'string' && address.trim() === '')
  if (empty) {
    return { isNative: true, addressForLookup: getNativeAddress(chain) }
  }
  if (isNativePlaceholder(address)) {
    return { isNative: true, addressForLookup: mapNativePlaceholderToAddress(address, chain) }
  }
  // 非空地址：规范化，并判断是否仍为原生（如 Polygon/Celo 传了地址）
  const normalized = normalizeTokenAddress(chain, address) ?? ...
  const isNative = isNativeTokenAddress(addressForLookup, chain) || ...
  return { isNative, addressForLookup }
}
```

### 3. tokenBatchService.querySingleToken

**文件**：`backend/src/graphql/services/tokenBatchService.ts` (298-355)

- 缓存键：`CacheKeys.token({ chain, address: address ?? undefined })` → `address` 为 null 时键中为 `''`
- 查本地：`AddressValidator.isChainOnlyForLookup(address)` 为 true 时调用 `getLocalToken(chain)`（不传 address）
- 返回 Token：`addressForSchema = isNativeToken ? TokenStandard.Native : cleanedToken.address`

### 4. localDataService.getLocalToken

**文件**：`backend/src/graphql/services/localDataService.ts` (615-660)

```typescript
// address 为 null/''/native → 按「仅链」查找
const isChainOnly = address == null || (address.trim() === '' || address.trim().toLowerCase() === 'native')
const effectiveAddress = isChainOnly ? undefined : address
// addressesToTry: 仅链时包含 wrapped 地址、getNativeVariants 等
```

### 5. CacheKeyBuilder

**文件**：`backend/src/graphql/utils/CacheKeyBuilder.ts` (689-713)

```typescript
// Token 缓存键：address 为 null/undefined/'' → ''
static token(params) {
  const addressForKey = address == null || (trim === '') ? '' : (Solana 保持/EVM 小写)
  return `TOKEN:${chain}:${addressForKey}`
}
```

---

## 三、数据源约定

**文件**：`backend/src/graphql/DATA_FLOW_AND_ADDRESS_CONVENTION.md`

- 缓存与查找：原生代币统一用 `''` 作为 address 键
- 数据源（unifiedDataSource、localTokens 等）中的原生代币，需与 `getNativeAddress(chain)` 或 `''` 等约定一致，由维护方保证

---

## 四、响应格式

**文件**：`backend/src/graphql/services/tokenBatchService.ts` (454-458)

```typescript
// GraphQL Token 类型：原生返回 TokenStandard.Native ('NATIVE')
const addressForSchema = isNativeToken ? TokenStandard.Native : (cleanedToken.address || ...)
```

前端 `gqlTokenToCurrencyInfo` 等通过 `token.address === TokenStandard.Native` 识别原生代币。

---

## 五、数据源格式（已确认）

`unifiedDataSource.json` 中原生 ETH 使用 `address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"`（DEFAULT_NATIVE_ADDRESS）存储，与 `resolveGraphQLTokenAddress` 返回的 `addressForLookup` 一致，匹配逻辑正确。

### 1. Polygon / Celo

前端对 Polygon、Celo 原生发送的是实际地址字符串，而非 null。后端通过 `normalizeTokenAddress` 和 `isNativeTokenAddress` 仍能正确识别为原生。

### 2. 新增原生代币到数据源

若在数据源中新增原生代币，应使用 `getNativeAddress(chain)` 或 `DEFAULT_NATIVE_ADDRESS`（如 `0xeeee...`），而非 `address: ''`，否则 `QueryResolver` 中 `!token.address` 会排除该条。

---

## 七、小结

| 层级           | 原生表示                         | 实现状态 |
|----------------|----------------------------------|----------|
| 前端请求       | `address: null`                 | ✅       |
| QueryResolver  | `resolveGraphQLTokenAddress`    | ✅       |
| tokenBatchService | `isChainOnlyForLookup` 分支   | ✅       |
| localDataService | `getLocalToken(chain)` 无 address | ✅   |
| CacheKey       | `addressForKey = ''`            | ✅       |
| 响应           | `address: TokenStandard.Native` | ✅       |

整体链路已对齐，核心在于数据源中原生代币的 address 格式与上述约定一致。
