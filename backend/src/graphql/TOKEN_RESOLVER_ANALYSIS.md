# TokenResolver.tokens 实现检查报告

## Schema 定义

```graphql
type TokenProject {
  id: ID!
  name: String
  tokens: [Token!]!  # ✅ 数组本身不能为 null，数组元素也不能为 null
  ...
}
```

**返回类型要求**：

- 数组本身：**不能为 null**（`!`）
- 数组元素：**不能为 null**（`Token!`）

## 实现检查结果

### ✅ 实现正确

**位置**: `server/src/graphql/resolvers/TokenResolver.ts` 第 1612-2042 行

#### 1. 返回类型检查

✅ **所有返回路径都返回 `[]` 而不是 `null`**：

- 第 1617 行：`if (!parent) return []`
- 第 1629 行：`return [] as ResolversParentTypes['TokenProject']['tokens']`
- 第 1714 行：`return []`
- 第 1777 行：`return []`
- 第 1827 行：`return []`
- 第 1837 行：`return []`
- 第 1861 行：`return []`
- 第 1870 行：`return []`
- 第 1880 行：`return []`
- 第 1933 行：`return []`
- 第 2021 行：`return []`
- 第 2025 行：`return []`
- 第 2035 行：`return [] as ResolversParentTypes['TokenProject']['tokens']`
- 第 2040 行：`return [] as ResolversParentTypes['TokenProject']['tokens']`

#### 2. Null 值过滤

✅ **使用 `.filter()` 确保数组元素不为 null**：

**缓存数据验证**（第 1681-1688 行）：

```typescript
.filter((token): token is ResolversParentTypes['TokenProject']['tokens'][number] =>
  token !== null &&
  token !== undefined &&
  !!token.id &&
  !!token.chain &&
  !!token.address &&
  token.__typename === 'Token'
)
```

**简单 project ID 结果过滤**（第 1798-1804 行）：

```typescript
.filter((token): token is Maybe<ResolversParentTypes['TokenProject']['tokens'][number]> | null | undefined =>
  token !== null &&
  token !== undefined &&
  !!token.chain &&
  !!token.id &&
  !!token.address
)
```

**多链查询结果过滤**（第 1998-2004 行）：

```typescript
.filter((token): token is ResolversParentTypes['TokenProject']['tokens'][number] =>
  token !== undefined &&
  token !== null &&
  !!(token as unknown as ResolversParentTypes['TokenProject']['tokens'][number]).chain &&
  !!(token as unknown as ResolversParentTypes['TokenProject']['tokens'][number]).id &&
  !!(token as unknown as ResolversParentTypes['TokenProject']['tokens'][number]).address
)
```

#### 3. 数据验证

✅ **验证关键字段**：

- **decimals 验证**（第 1650-1666, 1968-1985 行）：
  - 检查是否为有效整数（0-255）
  - 无效时使用默认值 18
  - 防止 NaN/Infinity 值

- **必需字段验证**（第 1646-1648 行）：
  - `id`、`chain`、`address` 必须存在
  - 缺失时返回 `null` 并在后续过滤中移除

#### 4. 错误处理

✅ **统一的错误处理**：

- 所有 `catch` 块返回 `[]`（第 2021, 2025 行）
- Promise `.catch()` 返回 `[]`（第 2040 行）
- 防御性检查确保返回数组（第 2027-2037 行）

#### 5. 防御性编程

✅ **多重检查确保返回类型正确**：

- 第 1771-1778 行：检查 `batchTokenProjectTokensMultiChain` 返回结果
- 第 1927-1934 行：检查 `batchQueryTokensByChainsAndAddressesMultiChain` 返回结果
- 第 2027-2037 行：检查 `measurePerformance` 返回结果

## 关键实现模式

### 1. 数据转换和验证流程

原始数据 → map() 转换 → filter() 过滤 null → 验证字段 → 返回数组

### 2. 缓存策略

- **缓存命中**：验证缓存数据，过滤无效项，更新缓存（第 1691-1698 行）
- **缓存未命中**：查询数据，验证并过滤，缓存结果

### 3. 多链查询支持

- 支持简单 project ID（如 "eth", "btc"）
- 支持多链 token 查询（bridged tokens）
- 自动处理 native token 地址转换

## 结论

✅ **`TokenProject.tokens` resolver 实现完全符合 schema 定义**：

1. ✅ 数组本身从不返回 `null`，总是返回 `[]`
2. ✅ 数组元素通过 `.filter()` 确保不为 `null`
3. ✅ 所有必需字段（id, chain, address）都经过验证
4. ✅ decimals 字段经过验证，防止 NaN/Infinity
5. ✅ 错误处理统一返回 `[]`
6. ✅ 防御性编程确保返回类型正确

**无需修改** - 实现已经正确且健壮。
