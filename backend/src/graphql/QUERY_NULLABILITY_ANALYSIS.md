# Query 返回类型 Nullability 分析

## GraphQL Schema 中的 Query 类型分析

### 不能返回 null 的查询（数组元素不能为 null）

以下查询返回数组类型 `[Type!]`，表示：

- **数组本身可以为 null**（可以返回 `null` 或空数组 `[]`）
- **数组中的元素不能为 null**（如果返回数组，数组中的每个元素都不能是 `null`）

#### 1. Pool 相关查询

- `topV3Pools(...): [V3Pool!]` - 数组可以为 null，但 V3Pool 元素不能为 null
- `topV4Pools(...): [V4Pool!]` - 数组可以为 null，但 V4Pool 元素不能为 null
- `v3PoolsForTokenPair(...): [V3Pool!]` - 数组可以为 null，但 V3Pool 元素不能为 null
- `v4PoolsForTokenPair(...): [V4Pool!]` - 数组可以为 null，但 V4Pool 元素不能为 null
- `topV2Pairs(...): [V2Pair!]` - 数组可以为 null，但 V2Pair 元素不能为 null

#### 2. Transaction 相关查询

- `v3Transactions(...): [PoolTransaction!]` - 数组可以为 null，但 PoolTransaction 元素不能为 null
- `v4Transactions(...): [PoolTransaction!]` - 数组可以为 null，但 PoolTransaction 元素不能为 null

#### 3. Protocol 数据查询

- `historicalProtocolVolume(...): [TimestampedAmount!]` - 数组可以为 null，但 TimestampedAmount 元素不能为 null
- `dailyProtocolTvl(...): [TimestampedAmount!]` - 数组可以为 null，但 TimestampedAmount 元素不能为 null

### 可以返回 null 的查询

以下查询的返回类型**没有 `!`**，表示可以返回 `null`：

#### 单个对象查询

- `v3Pool(...): V3Pool` - 可以返回 `null`
- `v4Pool(...): V4Pool` - 可以返回 `null`
- `v2Pair(...): V2Pair` - 可以返回 `null`
- `token(...): Token` - 可以返回 `null`
- `convert(...): Amount` - 可以返回 `null`
- `transactionNotification(...): TransactionNotification` - 可以返回 `null`
- `nftRoute(...): NftRouteResponse` - 可以返回 `null`

#### 数组查询（数组和元素都可以为 null）

- `v2Transactions(...): [PoolTransaction]` - 数组可以为 null，元素也可以为 null
- `tokens(...): [Token]` - 数组可以为 null，元素也可以为 null
- `tokenProjects(...): [TokenProject]` - 数组可以为 null，元素也可以为 null
- `searchTokens(...): [Token]` - 数组可以为 null，元素也可以为 null
- `portfolios(...): [Portfolio]` - 数组可以为 null，元素也可以为 null
- `topTokens(...): [Token]` - 数组可以为 null，元素也可以为 null

#### Connection 类型查询

- `topCollections(...): NftCollectionConnection` - 可以返回 `null`
- `nftAssets(...): NftAssetConnection` - 可以返回 `null`
- `nftCollections(...): NftCollectionConnection` - 可以返回 `null`
- `nftBalances(...): NftBalanceConnection` - 可以返回 `null`
- `nftActivity(...): NftActivityConnection` - 可以返回 `null`
- `nftCollectionBalances(...): NftCollectionBalanceConnection` - 可以返回 `null`

#### 其他查询

- `isV3SubgraphStale(...): Boolean` - 可以返回 `null`（虽然 Boolean 类型通常不应该为 null，但 schema 中允许）

## 重要注意事项

### 1. 数组类型 `[Type!]` 的含义

- 如果查询返回 `null`，这是有效的（表示没有数据）
- 如果查询返回 `[]`（空数组），这也是有效的（表示有数据但为空）
- **如果返回数组，数组中的每个元素都不能是 `null`**

### 2. 实现建议

对于返回 `[Type!]` 的查询，resolver 应该：

- 返回 `[]`（空数组）而不是 `null`，当没有数据时
- 确保数组中的每个元素都不是 `null`
- 如果发生错误，可以返回 `[]` 或抛出异常

对于返回 `Type` 的查询，resolver 应该：

- 可以返回 `null` 表示未找到
- 确保返回的对象符合类型定义

### 3. 当前实现检查结果

✅ **所有查询都已正确实现，符合 schema 定义**

#### ✅ `topV3Pools`

- **返回类型**: `[V3Pool!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 888, 1194, 1198, 1204 行）
  - 使用 `cleanArray` 过滤 null 值（第 1120 行）
  - 错误处理返回 `[]`（第 1198, 1204 行）

#### ✅ `topV4Pools`

- **返回类型**: `[V4Pool!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 3571, 3837, 3841, 3847 行）
  - 使用 `cleanArray` 过滤 null 值（第 3801 行）
  - 错误处理返回 `[]`（第 3841, 3847 行）

#### ✅ `v3PoolsForTokenPair`

- **返回类型**: `[V3Pool!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 1234, 1310, 1369, 1379, 1383, 1389 行）
  - 使用 `cleanArray` 过滤 null 值（第 1284, 1344 行）
  - 错误处理返回 `[]`（第 1383, 1389 行）

#### ✅ `v4PoolsForTokenPair`

- **返回类型**: `[V4Pool!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 3878, 3952, 4014, 4024, 4028, 4034 行）
  - 使用 `cleanArray` 过滤 null 值（第 3923, 3986 行）
  - 错误处理返回 `[]`（第 4028, 4034 行）

#### ✅ `topV2Pairs`

- **返回类型**: `[V2Pair!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 2720, 2970 行）
  - 使用 `cleanArray` 过滤 null 值（第 2935 行）
  - 错误处理返回 `[]`（第 2970 行）

#### ✅ `v3Transactions`

- **返回类型**: `[PoolTransaction!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 1426, 1447, 1494, 1567, 1661, 1670, 1685, 1689, 1695 行）
  - 使用 `cleanArray` 过滤 null 值（第 1554, 1647 行）
  - 错误处理返回 `[]`（第 1689, 1695 行）

#### ✅ `v4Transactions`

- **返回类型**: `[PoolTransaction!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 4070, 4201, 4304, 4319, 4325, 4330 行）
  - 使用 `cleanArray` 过滤 null 值（第 4188 行）
  - 错误处理返回 `[]`（第 4325, 4330 行）

#### ✅ `historicalProtocolVolume`

- **返回类型**: `[TimestampedAmount!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 4918, 4941, 4959, 4968, 5019, 5022, 5026 行）
  - 使用 `.filter()` 过滤 null 值（第 5006-5014 行）
  - 错误处理返回 `[]`（第 5022, 5026 行）

#### ✅ `dailyProtocolTvl`

- **返回类型**: `[TimestampedAmount!]`
- **实现状态**: ✅ 正确
  - 所有返回路径都返回 `[]` 而不是 `null`（第 5210, 5230, 5253, 5314, 5317, 5321 行）
  - 使用 `.filter()` 过滤 null 值（第 5301-5309 行）
  - 错误处理返回 `[]`（第 5317, 5321 行）

### 4. 关键实现模式

所有查询都遵循以下模式：

1. **使用 `cleanArray` 函数**:
   - `cleanArray` 函数（`server/src/graphql/utils/cleanup.ts` 第 854-872 行）自动过滤掉 `null` 和 `undefined` 值
   - 确保返回的数组中不包含 `null` 元素

2. **错误处理返回空数组**:
   - 所有 catch 块和错误处理都返回 `[]` 而不是 `null`
   - 使用 `.catch()` 处理 Promise 错误时也返回 `[]`

3. **Solana 链特殊处理**:
   - 对于 Solana 链，直接返回 `[]` 并缓存空结果
   - 避免不必要的查询

4. **数据验证和过滤**:
   - `historicalProtocolVolume` 和 `dailyProtocolTvl` 使用 `.filter()` 过滤无效值
   - 确保返回的数据符合 `TimestampedAmount` 类型要求

### 5. 结论

✅ **所有查询的实现都符合 GraphQL schema 定义**：

- 所有返回 `[Type!]` 的查询都返回 `[]` 而不是 `null`
- 所有数组元素都通过 `cleanArray` 或 `.filter()` 过滤，确保不包含 `null` 值
- 错误处理统一返回 `[]`，符合 schema 要求
