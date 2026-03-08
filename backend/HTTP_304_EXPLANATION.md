# HTTP 304 Not Modified 状态码说明

## 问题描述

ConnectRPC 端点（如 `/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`）返回 **304 Not Modified** 状态码，而不是 200 OK。

## 304 状态码的含义

**304 Not Modified** 是 HTTP 缓存机制的正常行为，表示：

- 服务器检测到客户端（浏览器）已缓存了该资源
- 资源自上次请求以来未发生更改
- 服务器不返回响应体，客户端应使用本地缓存

## 为什么会返回 304？

### 1. Express 的自动缓存处理

Express 的 `res.json()` 方法会自动处理条件请求：

- 如果响应设置了 **ETag** 或 **Last-Modified** 头
- 客户端在请求中发送了 **If-None-Match** 或 **If-Modified-Since** 头
- Express 会检查这些头是否匹配
- 如果匹配，Express 会自动返回 304，而不执行后续代码

### 2. 浏览器/客户端的缓存行为

浏览器会自动：

- 缓存 GET 请求的响应
- 在后续请求中发送 `If-None-Match` 或 `If-Modified-Since` 头
- 如果服务器返回 304，使用本地缓存的数据

### 3. 响应耗时说明

你看到的 `2164.128 ms` 耗时较长，这是因为：

- 服务器仍然需要执行部分逻辑（解析请求、查询数据等）
- 但在最终发送响应时，发现数据未更改
- 因此返回 304 而不发送响应体，节省带宽

## 这是问题吗？

**对于动态 API 数据，304 可能不是期望的行为**：

### 优点 ✅

- 节省带宽
- 减少服务器负载
- 提高响应速度（使用缓存）

### 缺点 ❌

- 可能返回过时数据
- 对于实时数据（如 DeFi 统计数据），应该总是获取最新数据
- 可能导致前端显示不一致的数据

## 解决方案

### 已实施的修复

我已经为所有 ConnectRPC 端点添加了禁用缓存的响应头：

```typescript
function setNoCacheHeaders(res: express.Response): void {
  // 禁用缓存，确保总是返回最新数据
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  // 不设置 ETag，避免 Express 自动返回 304
}
```

这些响应头会：

1. **`Cache-Control: no-cache, no-store, must-revalidate`**
   - `no-cache`: 不缓存响应
   - `no-store`: 不存储响应
   - `must-revalidate`: 必须重新验证

2. **`Pragma: no-cache`**
   - HTTP/1.0 兼容性，确保旧客户端也不缓存

3. **`Expires: 0`**
   - 立即过期，确保不使用缓存

4. **不设置 ETag**
   - 避免 Express 自动检查条件请求并返回 304

### 应用范围

已应用到所有 ConnectRPC 端点：

- ✅ `/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`
- ✅ `/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings`
- ✅ `/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats`
- ✅ `/v2/pools.v1.PoolsService/ListPositions`
- ✅ `/v2/pools.v1.PoolsService/GetPosition`
- ✅ `/v2/pools.v1.PoolsService/GetPair`
- ✅ `/v2/pools.v1.PoolsService/ListPools`
- ✅ `/v2/pools.v1.PoolsService/GetRewards`
- ✅ `/v2/search.v1.SearchService/SearchTokens`

## 验证修复

修复后，你应该看到：

- ✅ 状态码变为 **200 OK**（而不是 304）
- ✅ 每次请求都返回完整的数据
- ✅ 响应头包含 `Cache-Control: no-cache, no-store, must-revalidate`

## 如果仍然看到 304

如果修复后仍然看到 304，可能的原因：

1. **浏览器缓存**
   - 清除浏览器缓存
   - 使用硬刷新（Ctrl+Shift+R 或 Cmd+Shift+R）
   - 使用无痕模式测试

2. **代理缓存**
   - 检查是否有反向代理（如 Nginx）在缓存响应
   - 检查 CDN 缓存设置

3. **代码未重新加载**
   - 重启服务器
   - 确保代码更改已生效

## 性能考虑

### 禁用缓存的影响

**优点**：

- ✅ 总是返回最新数据
- ✅ 数据一致性更好
- ✅ 适合实时数据

**缺点**：

- ⚠️ 增加服务器负载
- ⚠️ 增加带宽使用
- ⚠️ 响应可能稍慢

### 替代方案（如果需要缓存）

如果将来需要缓存，可以考虑：

1. **短期缓存**（如 30 秒）：

   ```typescript
   res.setHeader('Cache-Control', 'public, max-age=30');
   ```

2. **基于数据的缓存**：
   - 在服务层实现缓存逻辑
   - 根据数据更新频率设置缓存时间
   - 使用 Redis 等缓存系统

3. **条件缓存**：
   - 只对特定端点启用缓存
   - 根据请求参数决定是否缓存

## 总结

- **304 是正常的 HTTP 缓存行为**，不是错误
- **对于动态 API 数据，应该禁用缓存**，确保数据新鲜度
- **已为所有 ConnectRPC 端点添加了禁用缓存的响应头**
- **修复后，应该看到 200 OK 而不是 304**

如果修复后仍然看到 304，请检查浏览器缓存或代理设置。
