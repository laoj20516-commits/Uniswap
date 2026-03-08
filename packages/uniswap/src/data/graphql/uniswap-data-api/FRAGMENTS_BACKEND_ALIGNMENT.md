# fragments.ts 后端完全一致清单

本文件列出 `packages/uniswap/src/data/graphql/uniswap-data-api/fragments.ts` 中**所有**需要后端实现的约定，后端必须完全遵循。

## 导出清单（后端须引用，不可自实现）

| 导出 | 用途 |
|------|------|
| `TokenQueryVariables` | token(chain, address) 参数类型 |
| `currencyIdToGraphQLTokenVariables` | currencyId → (chain, address) 转换 |

---

## 一、参数类型与名称（TokenQueryVariables）

| 项目 | fragments.ts 定义 | 后端必须 |
|------|-------------------|----------|
| 参数名 | `chain`, `address` | ✅ 使用相同名称，不自定义 |
| chain 类型 | `string`（GraphQL Chain 枚举值，如 `'ETHEREUM'`） | ✅ schema: `chain: Chain!` |
| address 类型 | `string \| null` | ✅ schema: `address: String`（可选） |
| 原生 ETH | `address: null` | ✅ 接受 null，不要求 DEFAULT_NATIVE_ADDRESS |

---

## 二、currencyIdToGraphQLAddress 语义（必须一致）

**来源**：`packages/uniswap/src/utils/currencyId.ts`

| 场景 | 前端返回 | 后端接收后处理 |
|------|----------|----------------|
| 空 currencyId | `null` | `resolveGraphQLTokenAddress(chain, null)` → 原生 |
| 无有效 chainId | `null` | 同上 |
| 原生（非 Polygon/Celo）| `null` | 同上 |
| Polygon 原生 | 实际地址字符串 | 能识别为原生并正确查数据 |
| Celo 原生 | 实际地址字符串 | 同上 |
| 其他 ERC20 | `address.toLowerCase()` | 按地址查 |

---

## 三、toGraphQLChain 输出（Chain 枚举值）

**来源**：`packages/uniswap/src/features/chains/utils.ts` → `getChainInfo(chainId).backendChain.chain`

后端 schema 的 `enum Chain` **必须**与以下值完全一致（大小写、拼写）：

```
ARBITRUM, ARBITRUM_SEPOLIA, ASTROCHAIN_SEPOLIA, AVALANCHE, BASE, BASE_SEPOLIA,
BLAST, BNB, CELO, ETHEREUM, ETHEREUM_GOERLI, ETHEREUM_SEPOLIA, MONAD_TESTNET,
OPTIMISM, POLYGON, SOLANA, SONEIUM, UNICHAIN, UNKNOWN_CHAIN, WORLDCHAIN, ZKSYNC, ZORA
```

---

## 四、GraphQL 查询签名

```graphql
token(chain: Chain!, address: String): Token
```

- `chain` 必填
- `address` 可选（null 表示原生）
- 参数顺序：`chain` 在前，`address` 在后

---

## 五、Apollo 缓存 key fields（Token 规范化）

fragments 的 `from` 对象用于 Apollo 缓存 key：

```typescript
{
  __typename: 'Token',
  address,   // string | null
  chain      // string
}
```

后端 Token 返回必须包含：

| 字段 | 要求 |
|------|------|
| `__typename` | `'Token'` |
| `id` | 格式 `chain:address` 或 `chain:''`（原生） |
| `chain` | Chain 枚举值 |
| `address` | 原生时 `TokenStandard.Native`（'NATIVE'）或与前端 `gqlTokenToCurrencyInfo` 兼容 |

---

## 六、Fragment 名称（仅前端 Apollo 使用）

以下 fragment 名称供 Apollo cache 使用，后端需确保 Token resolver 能解析对应字段：

- TokenParts
- TokenBasicInfoParts
- TokenMarketParts
- TokenBasicProjectParts
- TokenProjectUrlsParts
- TokenProjectMarketsParts

---

## 七、currencyIdToGraphQLTokenVariables

**已从 fragments.ts 导出**，后端若收到 `currencyId` 需转为 `(chain, address)` 时，**必须**直接导入使用：

```typescript
import { currencyIdToGraphQLTokenVariables } from 'uniswap/src/data/graphql/uniswap-data-api/fragments'
// 或 backend: from 'packages/uniswap/src/data/graphql/uniswap-data-api/fragments'

const { chain, address } = currencyIdToGraphQLTokenVariables(currencyId)
// 再用于 token 查询或缓存键
```

**禁止**在后端自行实现等价逻辑，必须使用此导出以保持完全一致。

---

## 八、实现检查清单

| # | 项目 | 后端实现位置 | 状态 |
|---|------|--------------|------|
| 1 | TokenQueryVariables 类型引用 | graphql.queries.ts, CacheKeyBuilder | ✅ |
| 2 | token(chain, address) 参数名 | schema, QueryResolver | ✅ |
| 3 | address: null → 原生 | resolveGraphQLTokenAddress | ✅ |
| 4 | Polygon/Celo 原生传地址 | resolveGraphQLTokenAddress, tokenWeb convertTokenAddress | ✅ |
| 5 | Chain 枚举与 toGraphQLChain 一致 | schema.ts（来自 packages schema） | ✅ |
| 6 | Token 返回 __typename | tokenBatchService, QueryResolver 所有 Token 构造处 | ✅ |
| 7 | REST/TokenWeb 原生传 null | tokenWeb convertTokenAddress（NATIVE/native → null） | ✅ |

---

## 九、单一来源

- **类型定义**：`fragments.ts` 的 `TokenQueryVariables`
- **address 语义**：`currencyId.ts` 的 `currencyIdToGraphQLAddress`
- **chain 枚举**：`toGraphQLChain` 输出 = `schema.graphql` 的 `enum Chain`
- **Schema**：`packages/uniswap/.../schema.graphql` → backend 通过 `generate:backend-schema` 生成

后端不单独定义上述约定，均从 packages/uniswap 沿用。
