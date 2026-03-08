# CACHE_TTL 配置说明

## 问题分析

### 为什么需要区分 `TOKEN_INFO` 和 `TOKEN_LIST`？

1. **`TOKEN_INFO`** - 单个 Token 的基础信息
   - 用途：缓存单个 token 的详细信息（symbol, name, decimals, price 等）
   - 查询类型：`token(chain, address)`
   - 缓存键格式：`token:chain:address`
   - 数据特点：变化频率低，适合长期缓存（50分钟）

2. **`TOKEN_LIST`** - Token 列表查询
   - 用途：缓存 token 列表查询结果（swappableTokens, topTokens 等）
   - 查询类型：
     - `swappableTokens(chain, first, skip)` - 可交换代币列表
     - `topTokens(chain, page, pageSize)` - 热门代币列表
   - 缓存键格式：
     - `swappableTokens:chain:first:skip`
     - `topTokensThreeLayer:ranking:layer3:chain`
   - 数据特点：列表可能变化（新 token 加入、排序变化），但整体变化频率中等（50分钟）

## 修复内容

### 1. 添加 `TOKEN_LIST` 到 `CACHE_TTL`

```typescript
export const CACHE_TTL = {
  // ...
  TOKEN_INFO: 5 * 60 * 1000 * 10, // 50 minutes - Token 基础信息（单个 token）
  TOKEN_LIST: 5 * 60 * 1000 * 10, // 50 minutes - Token 列表（swappableTokens, topTokens 等）
  // ...
}
```

### 2. 更新 `swappableTokens` resolver

**修复前：**

```typescript
setCached(cacheKey, cleanedTokens, CACHE_TTL.TOKEN_INFO) // ❌ 错误：这是列表，不是单个 token
```

**修复后：**

```typescript
setCached(cacheKey, cleanedTokens, CACHE_TTL.TOKEN_LIST) // ✅ 正确：这是 token 列表
```

### 3. 更新 `warmupTopTokensCache` 函数

**修复前：**

```typescript
setCached(generateCacheKey('topTokensThreeLayer:ranking:layer3', { chain }), [], CACHE_TTL.TOKEN_INFO) // ❌ 错误
```

**修复后：**

```typescript
setCached(generateCacheKey('topTokensThreeLayer:ranking:layer3', { chain }), [], CACHE_TTL.TOKEN_LIST) // ✅ 正确
```

## 缓存策略匹配

### 前端查询 → 后端缓存

| 前端查询 | 后端 Resolver | 缓存键 | TTL | 状态 |
| `swappableTokens` | `swappableTokens` | `swappableTokens:chain:first:skip` | `TOKEN_LIST` | ✅ 已修复 |
| `topTokens` | `warmupTopTokensCache` | `topTokensThreeLayer:ranking:layer3:chain` | `TOKEN_LIST` | ✅ 已修复 |
| `token(chain, address)` | `token` | `token:chain:address` | `TOKEN_INFO` | ✅ 正确 |

### 缓存层级

- **Layer1 (LRU)**: `TOKEN_INFO` - 单个 token 基础信息
- **Layer2 (内存)**: `TOKEN_LIST` - Token 列表查询结果
- **Layer3 (Redis)**: Token Market 数据（价格、交易量等）

## 验证

所有修改已完成，确保：

1. ✅ `TOKEN_LIST` 已添加到 `CACHE_TTL`
2. ✅ `swappableTokens` resolver 使用 `TOKEN_LIST`
3. ✅ `warmupTopTokensCache` 使用 `TOKEN_LIST`
4. ✅ 单个 token 查询仍使用 `TOKEN_INFO`
5. ✅ 前端查询与后端缓存完全匹配
