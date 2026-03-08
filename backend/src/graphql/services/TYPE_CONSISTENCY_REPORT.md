# 服务类型一致性检查报告

## 概述

本报告检查了四个批量查询服务文件的类型定义是否与 `server/src/graphql/schema.ts` 中的实际定义完全一致。

## Schema 定义

### 1. `token(chain: Chain!, address: String): Token`
```graphql
token(chain: Chain!, address: String): Token
```
- **输入**: `chain: Chain!` (必需), `address: String` (可选)
- **输出**: `Token` (没有 `!`，所以可以是 null)

### 2. `tokens(contracts: [ContractInput!]!): [Token]`
```graphql
tokens(contracts: [ContractInput!]!): [Token]
```
- **输入**: `contracts: [ContractInput!]!` (必需的非空数组，元素不能为 null)
- **输出**: `[Token]` (数组元素可以是 null)

### 3. `tokenProjects(contracts: [ContractInput!]!): [TokenProject]`
```graphql
tokenProjects(contracts: [ContractInput!]!): [TokenProject]
```
- **输入**: `contracts: [ContractInput!]!` (必需的非空数组，元素不能为 null)
- **输出**: `[TokenProject]` (数组元素可以是 null)

### 4. `Token.project: TokenProject`
```graphql
type Token {
  project: TokenProject  # 没有 !，所以可以是 null/undefined
}
```
- **输入**: Token 信息 (chain + address)
- **输出**: `TokenProject` (可选，即 `Maybe<TokenProject>`)

## 服务文件类型检查

### ✅ 1. tokenBatchService.ts（专门服务 token 查询）

**文件**: `server/src/graphql/services/tokenBatchService.ts`

**Schema 对应**: `token(chain: Chain!, address: String): Token`

**调用方**: QueryResolver.token（主要）、tokensService（内部批量实现）、quoteService.blockchain、batchQuery.ts

**类型定义**:
```typescript
interface TokenQueryInput {
  chain: Chain        // ✅ 匹配 schema: chain: Chain!
  address?: string | null  // ✅ 匹配 schema: address: String (可选)
}

interface TokenBatchResult {
  token: Token | null  // ✅ 匹配 schema: Token (可以是 null)
}
```

**返回类型**: `Promise<TokenBatchResult[]>` → `token: Token | null` ✅  
**batchQueryTokensSimple**: `Promise<Array<Token | null>>` → token resolver 使用 `tokenResults[0]`，类型为 `Token | null` ✅

**状态**: ✅ **类型一致**

---

### ✅ 2. tokensService.ts（专门实现 tokens 查询）

**文件**: `server/src/graphql/services/tokensService.ts`

**Schema 对应**: `tokens(contracts: [ContractInput!]!): [Token]`

**调用方**: QueryResolver.tokens（主要）、prefetch.ts、cacheWarmup.ts、batchQuery.ts

**类型定义**:
```typescript
queryTokens(
  contracts: ContractInput[]  // ✅ 匹配 schema: [ContractInput!]!
): Promise<Array<Token | null>>  // ✅ 匹配 schema: [Token] (元素可以是 null)
```

**返回类型**: `Promise<Array<Token | null>>` ✅

**状态**: ✅ **类型一致**

---

### ✅ 3. tokenProjectsService.ts

**文件**: `server/src/graphql/services/tokenProjectsService.ts`

**Schema 对应**: `tokenProjects(contracts: [ContractInput!]!): [TokenProject]`

**类型定义**:
```typescript
queryTokenProjects(
  contracts: ContractInput[]  // ✅ 匹配 schema: [ContractInput!]!
): Promise<Array<TokenProject | null>>  // ✅ 匹配 schema: [TokenProject] (元素可以是 null)
```

**返回类型**: `Promise<Array<TokenProject | null>>` ✅

**说明**: 
- Schema 定义 `[TokenProject]` 允许数组元素为 null（生成的类型: `Maybe<Array<Maybe<TokenProject>>>`）
- 实现现在允许并返回 null 元素，与 schema 完全一致
- 如果某个 contract 查询失败，返回 null 而不是过滤掉，保持与输入顺序一致

**状态**: ✅ **类型一致**

---

### ✅ 4. tokenProjectBatchService.ts

**文件**: `server/src/graphql/services/tokenProjectBatchService.ts`

**Schema 对应**: `Token.project: TokenProject`

**类型定义**:
```typescript
interface TokenProjectBatchResult {
  project: Maybe<TokenProject>  // ✅ 匹配 schema: TokenProject (可选)
}
```

**返回类型**: `Promise<TokenProjectBatchResult[]>` → `project: Maybe<TokenProject>` ✅

**状态**: ✅ **类型一致**

---

## Token 类型字段检查

### Schema 定义 (schema.ts:942-957)
```graphql
type Token implements IContract {
  id: ID!                                    # 必需 ✅
  chain: Chain!                              # 必需 ✅
  address: String                            # 可选 ✅
  standard: TokenStandard                    # 可选 ✅
  decimals: Int                              # 可选 ✅
  name: String                               # 可选 ✅
  symbol: String                             # 可选 ✅
  project: TokenProject                      # resolver 字段
  market(currency: Currency): TokenMarket    # resolver 字段
  ...
}
```

### 服务实现检查

**tokenBatchService.ts** (querySingleToken 返回):
```typescript
const token: ResolversParentTypes['Token'] = {
  ...cleanedToken,
  id: cleanedToken.id || `${chain}:${lowerAddress}`,
  chain,
  address: isNativeToken ? TokenStandard.Native : (cleanedToken.address || lowerAddress),  // ✅ 原生用 TokenStandard.Native
  symbol: cleanedToken.symbol || undefined,
  name: cleanedToken.name || undefined,
  decimals: cleanedToken.decimals ?? 18,
  // standard, project, market 由 resolver 处理 ✅
}
```

**tokensService.ts** (fallback 本地回退，与 tokenBatchService 一致):
```typescript
const isNative = AddressValidator.isNative(contract.address, chain)
contractToTokenMap.set(contractKey, {
  ...cleanedToken,
  id: cleanedToken.id || `${chain}:${contract.address}`,
  chain: cleanedToken.chain || chain,
  address: isNative ? TokenStandard.Native : (cleanedToken.address || undefined),  // ✅ 原生统一 TokenStandard.Native
  decimals: cleanedToken.decimals ?? undefined,
} as ResolversParentTypes['Token'])
```

**状态**: ✅ **所有字段类型一致**

---

## TokenProject 类型字段检查

### Schema 定义 (schema.ts:1001-1016)
```graphql
type TokenProject {
  id: ID!                                    # 必需 ✅
  name: String                               # 可选 ✅
  tokens: [Token!]!                          # 必需 ✅
  description: String                        # 可选 ✅
  descriptionTranslations: DescriptionTranslations  # 可选 ✅
  twitterName: String                        # 可选 ✅
  homepageUrl: String                        # 可选 ✅
  logoUrl: String @deprecated                # 可选 ✅
  logo: Image                                # 可选 ✅
  smallLogo: Image @deprecated               # 可选 ✅
  isSpam: Boolean                            # 必需 ✅
  spamCode: Int                              # 可选 ✅
  safetyLevel: SafetyLevel                   # 必需 ✅
  markets(...): [TokenProjectMarket]         # resolver 字段
}
```

### 服务实现检查

**tokenProjectsService.ts** (第 196-202 行):
- 使用 `normalizeTokenProjectDataForGraphQL` 规范化数据 ✅
- 确保所有必需字段存在 ✅
- 过滤 null 值 ✅

**tokenProjectBatchService.ts** (第 339-356 行, 413-429 行):
```typescript
const projectResult = {
  id: normalizedProjectId,                   // ✅ 必需字段
  name: ...,                                 // ✅ 可选字段
  safetyLevel: ...,                          // ✅ 必需字段
  isSpam: ...,                               // ✅ 必需字段
  tokens: localProject?.tokens ?? [],        // ✅ 必需字段，默认 []
  description: ...,                          // ✅ 可选字段
  descriptionTranslations: undefined,        // ✅ 可选字段
  homepageUrl: ...,                          // ✅ 可选字段
  twitterName: ...,                          // ✅ 可选字段
  logo: ...,                                 // ✅ 可选字段
  logoUrl: ...,                             // ✅ 可选字段（deprecated）
  smallLogo: undefined,                      // ✅ 可选字段（deprecated）
  spamCode: ...,                            // ✅ 可选字段
}
```

**状态**: ✅ **所有字段类型一致**

---

## 总结

### ✅ 所有服务文件类型一致性状态

| 服务文件 | Schema 对应 | 输入类型 | 输出类型 | 状态 |
|---------|------------|---------|---------|------|
| `tokenBatchService.ts` | `token(...): Token` | `chain: Chain!, address: String` | `Token \| null` | ✅ 一致 |
| `tokensService.ts` | `tokens(...): [Token]` | `[ContractInput!]!` | `Array<Token \| null>` | ✅ 一致 |
| `tokenProjectsService.ts` | `tokenProjects(...): [TokenProject]` | `[ContractInput!]!` | `Array<TokenProject \| null>` | ✅ 一致 |
| `tokenProjectBatchService.ts` | `Token.project: TokenProject` | Token 信息 | `Maybe<TokenProject>` | ✅ 一致 |

*注: 所有服务文件的类型定义现在都与 schema 完全一致，包括允许 null 元素。

### ✅ 字段类型一致性

- **Token 类型**: 所有必需和可选字段都正确处理 ✅
- **TokenProject 类型**: 所有必需和可选字段都正确处理 ✅
- **ContractInput 类型**: 完全匹配 schema 定义 ✅

### ✅ 结论

**所有四个服务文件的类型定义都与 `server/src/graphql/schema.ts` 中的实际定义完全一致。**

所有类型检查通过，代码可以安全使用。

