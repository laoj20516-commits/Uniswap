# 自动添加缺失 Token 功能

## 功能说明

当系统检测到缺失的 token 数据时（出现 "TokenProject: No local data for" 错误），可以自动将这些 token 添加到 `localTokens.json` 文件中。

## 启用方式

设置环境变量 `AUTO_ADD_MISSING_TOKENS=true` 来启用自动添加功能。

### 方法 1: 环境变量文件

在 `.env` 文件中添加：
```
AUTO_ADD_MISSING_TOKENS=true
```

### 方法 2: 启动时设置

```bash
AUTO_ADD_MISSING_TOKENS=true npm start
```

### 方法 3: package.json 脚本

在 `package.json` 的脚本中添加：
```json
{
  "scripts": {
    "start:auto-add": "AUTO_ADD_MISSING_TOKENS=true npm start"
  }
}
```

## 工作原理

1. **检测缺失数据**：当 GraphQL 查询请求某个 token 的 project 数据，但本地数据源中不存在时，系统会检测到缺失。

2. **加入队列**：缺失的 token 会被加入后台处理队列，不会阻塞当前的 GraphQL 查询。

3. **自动获取信息**：
   - 优先从 CoinGecko API 获取 token 信息（包含 logo）
   - 如果失败，从区块链 RPC 获取基本信息
   - 如果都失败，使用默认值

4. **自动添加**：获取到信息后，自动添加到 `localTokens.json` 文件。

5. **缓存更新**：添加成功后，自动清除缓存，确保新数据立即可用。

## 特性

- ✅ **非阻塞**：后台异步处理，不影响 GraphQL 查询性能
- ✅ **去重**：自动检测重复，避免重复添加
- ✅ **速率限制**：每 2 秒最多处理 1 个 token，避免 API 限流
- ✅ **错误处理**：失败后会在 1 小时后重试
- ✅ **自动重试**：支持失败后自动重试机制

## 监控和调试

### 查看队列状态

可以通过日志查看自动添加的状态：

```typescript
import { getQueueStatus } from './graphql/services/autoAddTokenService.js'

const status = getQueueStatus()
console.log(status)
// {
//   queueSize: 2,      // 队列中等待处理的 token 数量
//   processing: 1,     // 正在处理的 token 数量
//   added: 10,         // 已成功添加的 token 数量
//   failed: 2          // 失败的 token 数量
// }
```

### 日志级别

启用 `VERBOSE_LOGS=true` 可以看到详细的自动添加日志：

```bash
VERBOSE_LOGS=true AUTO_ADD_MISSING_TOKENS=true npm start
```

## 注意事项

1. **性能影响**：自动添加功能在后台运行，不会影响 GraphQL 查询性能。

2. **API 限制**：
   - CoinGecko API 有速率限制，系统会自动控制请求频率
   - 建议设置 `COINGECKO_API_KEY` 环境变量以提高速率限制

3. **文件写入**：
   - 自动添加会直接修改 `localTokens.json` 文件
   - 建议定期备份该文件

4. **数据准确性**：
   - 自动获取的数据可能不完整（特别是从区块链 RPC 获取时）
   - 建议后续使用 `update:token-info` 脚本手动完善信息

## 手动添加 vs 自动添加

- **自动添加**：适合运行时动态发现缺失的 token，自动补充基本数据
- **手动添加**：适合批量添加已知的 token，可以确保数据完整性和准确性

建议结合使用：
1. 启用自动添加功能，处理运行时发现的缺失 token
2. 定期检查自动添加的 token，使用 `update:token-info` 脚本完善信息
3. 对于重要的 token，使用 `add:missing-tokens` 脚本手动添加，确保数据完整

## 相关脚本

- `npm run add:missing-tokens` - 批量添加已知的缺失 token
- `npm run update:token-info` - 更新已存在 token 的信息
- `npm run download:token-logos` - 下载 token logo 图片

