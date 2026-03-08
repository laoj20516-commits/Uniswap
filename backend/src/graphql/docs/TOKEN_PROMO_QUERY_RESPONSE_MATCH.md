# TokenPromo 查询与后端返回结构对照

本文档说明前端 **TokenPromo** 查询与后端端点/服务返回的数据结构是否一致。

## 1. 前端查询与期望类型

**查询定义**（`packages/uniswap/src/data/graphql/uniswap-data-api/web/landing.graphql`）：

```graphql
query TokenPromo($chain: Chain!, $address: String = null) {
  token(chain: $chain, address: $address) {
    id
    address
    chain
    market(currency: USD) {
      id
      price {
        id
        value
      }
      pricePercentChange(duration: DAY) {
        id
        value
      }
    }
  }
}
```

**前端期望类型**（`packages/uniswap/.../__generated__/types-and-hooks.ts`）：

```ts
export type TokenPromoQuery = {
  __typename?: 'Query'
  token?: {
    __typename?: 'Token'
    id: string
    address?: string | undefined
    chain: Chain
    market?: {
      __typename?: 'TokenMarket'
      id: string
      price?: { __typename?: 'Amount'; id: string; value: number } | undefined
      pricePercentChange?: { __typename?: 'Amount'; id: string; value: number } | undefined
    } | undefined
  } | undefined
}
```

**前端使用**（`apps/web/src/pages/Landing/components/cards/WebappCard.tsx`）：

- `tokenPromoQuery.data?.token?.market?.price?.value ?? 0`
- `tokenPromoQuery.data?.token?.market?.pricePercentChange?.value ?? 0`

---

## 2. 后端端点与解析链

| 层级 | 位置 | 说明 |
|------|------|------|
| 入口 | `backend/src/graphql/resolvers/QueryResolver.ts` → `token` | 接收 `(chain, address)`，可走缓存 / unifiedDataSource / batchQueryTokensSimple |
| Token 数据 | `backend/src/graphql/services/tokenBatchService.ts` → `batchQueryTokensSimple` | 本地数据源 + cleanTokenData，返回 `Token`（含 `id`, `chain`, `address`，原生为 `address: 'NATIVE'`） |
| Token.market | `backend/src/graphql/resolvers/Token_implements_IContract_Resolver.ts` → `market` | 根据 `currency`（如 USD）返回 `TokenMarket`：`id`, `token`, `price`, `pricePercentChange`（来自本地/缓存时可带通用值）等 |
| TokenMarket.price | 同上 / 缓存 / localDataService | 返回 `Amount`：`{ id, value, currency }` |
| TokenMarket.pricePercentChange(duration) | `Token_implements_IContract_Resolver.ts` → `TokenMarket.pricePercentChange` | **带参数** `duration: DAY`，调用 `getTokenPricePercentChange(..., duration, ...)`，返回 `Amount`：`{ id, value, currency }` |

---

## 3. 字段级对照与一致性

| 前端期望字段 | 后端来源 | 是否一致 |
|--------------|----------|----------|
| `token.id` | `Query.token` 返回的 Token：来自 cache / unifiedDataSource / batchQueryTokensSimple；格式 `{chain}:{address}` 或 cleanedToken.id | ✅ |
| `token.address` | 同上；非原生为规范化地址，**原生为 `TokenStandard.Native`（'NATIVE'）**，与前端 `NATIVE_CHAIN_ID` 一致 | ✅ |
| `token.chain` | 所有路径均设置 `chain`；tokenBatchService 缓存命中时也会补全 `chain` | ✅ |
| `token.market.id` | Token.market 解析器返回 `id: localMarket.id \|\| \`${chain}:${address}:market\`` | ✅ |
| `token.market.price` | Token.market 返回 `price: Amount { id, value, currency }`（含校验与稳定币修正） | ✅ |
| `token.market.price.id` | 各 Amount 均带 `id`（或生成 `${chain}:${address}:price` 等） | ✅ |
| `token.market.price.value` | `value` 为 number，经 NaN/Infinity 校验 | ✅ |
| `token.market.pricePercentChange(duration: DAY)` | **TokenMarket.pricePercentChange** 字段解析器，`args.duration === 'DAY'`，返回 `Amount { id, value, currency }` | ✅ |
| `token.market.pricePercentChange.id` | 解析器内 `priceChangeData.id \|\| \`${chain}:${address}:pricePercentChange:${duration}:...\`` | ✅ |
| `token.market.pricePercentChange.value` | `getTokenPricePercentChange` 返回的 value，经校验后为 number | ✅ |

---

## 4. 结论

- **端点**：GraphQL `Query.token(chain, address)`，由 `QueryResolver.token` 与 `tokenBatchService.batchQueryTokensSimple`（及缓存、unifiedDataSource）共同完成。
- **服务**：`tokenBatchService`、`localDataService`、`Token_implements_IContract_Resolver`（Token.market、TokenMarket.price、TokenMarket.pricePercentChange）、`tokenMarketService`（getTokenPricePercentChange 等）。
- **结构**：后端返回的 `Token`、`TokenMarket`、`Amount` 形状与前端 `TokenPromoQuery` 类型一致；`token.address` 对原生代币为 `'NATIVE'`，与前端 `NATIVE_CHAIN_ID` 一致；`market(currency: USD)` 与 `pricePercentChange(duration: DAY)` 均有对应解析器且返回带 `id`、`value` 的 `Amount`。

**无需调整**：当前后端端点与服务返回的数据结构与前端 TokenPromo 查询的期望类型一致。
