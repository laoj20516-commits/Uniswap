# V4 RewardsCampaign 实现完整指南

## 概述

V4 RewardsCampaign 支持已完全实现，允许从 Uniswap Pools API 获取 V4 池的奖励活动数据。

**重要说明**: V4 subgraph **不包含** RewardsCampaign 实体，因此此数据必须从外部 Uniswap Pools API 获取。

## 实现状态

✅ **已完成的功能**:

- 从 Uniswap Pools API v2 获取 rewards 数据
- 支持 ConnectRPC 和 REST 两种端点格式（自动降级）
- 完整的缓存机制（5分钟 TTL）
- 错误处理和优雅降级
- 重试机制（指数退避，最多 2 次）
- 超时保护（10秒）
- 数据格式转换（支持多种 API 响应格式）
- 详细的日志记录

## 环境配置

### 必需的环境变量

在 `.env` 文件中添加以下配置：

```env
# Rewards API 配置
REWARDS_API_ENABLED=true                    # 是否启用 Rewards API（默认: true）
REWARDS_API_URL=https://api.uniswap.org/v2  # Rewards API 基础 URL（默认: https://api.uniswap.org/v2）
REWARDS_API_TIMEOUT=10000                   # API 超时时间（毫秒，默认: 10000）
```

### 配置说明

| 变量名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `REWARDS_API_ENABLED` | boolean | `true` | 设置为 `false` 可禁用 Rewards API，所有请求将返回 null |
| `REWARDS_API_URL` | string | `https://api.uniswap.org/v2` | Uniswap Pools API 的基础 URL |
| `REWARDS_API_TIMEOUT` | number | `10000` | API 请求的超时时间（毫秒） |

## API 端点格式

### 支持的端点格式

实现支持两种 API 端点格式，系统会自动尝试：

#### 1. ConnectRPC 风格（主要）

```
POST /pools.v1.PoolsService/GetRewards
Content-Type: application/json

{
  "chainId": 1,
  "poolId": "0x..."
}
```

#### 2. REST 风格（备用）

```
GET /pools/v1/rewards?chainId=1&poolId=0x...
Accept: application/json
```

系统会首先尝试 ConnectRPC 端点，如果返回 404，则自动回退到 REST 端点。

## GraphQL 使用

### 查询示例

```graphql
query V4Pool($chain: Chain!, $poolId: String!) {
  v4Pool(chain: $chain, poolId: $poolId) {
    id
    poolId
    rewardsCampaign {
      id
      boostedApr
      startTimestamp
      endTimestamp
      totalRewardAllocation
      distributedRewards
    }
  }
}
```

### 响应示例

**有奖励活动**:

```json
{
  "data": {
    "v4Pool": {
      "id": "0x...",
      "poolId": "0x...",
      "rewardsCampaign": {
        "id": "campaign-123",
        "boostedApr": 12.5,
        "startTimestamp": 1698768000,
        "endTimestamp": 1720310400,
        "totalRewardAllocation": "1000000000000000000",
        "distributedRewards": "500000000000000000"
      }
    }
  }
}
```

**无奖励活动**（正常情况，不是错误）:

```json
{
  "data": {
    "v4Pool": {
      "id": "0x...",
      "poolId": "0x...",
      "rewardsCampaign": null
    }
  }
}
```

## 实现细节

### 文件结构

```
server/src/graphql/
├── services/
│   └── rewardsService.ts         # Rewards 服务实现
├── resolvers/
│   └── V4PoolResolver.ts         # V4Pool rewardsCampaign 字段解析器
└── config/
    └── env.ts                    # 环境配置（包含 rewards 配置）
```

### 核心函数

#### `fetchV4PoolRewardsCampaign(chain, poolId)`

主要入口函数，实现完整的获取流程：

```typescript
export async function fetchV4PoolRewardsCampaign(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null>
```

**流程**:

1. 检查缓存（5分钟 TTL）
2. 如果缓存未命中，调用 API（带重试）
3. 转换 API 响应格式
4. 缓存结果（包括 null）
5. 返回数据或 null

#### `fetchRewardsFromAPI(chain, poolId)`

从 Uniswap Pools API 获取数据：

```typescript
async function fetchRewardsFromAPI(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null>
```

**特性**:

- 支持 ConnectRPC 和 REST 两种端点
- 自动降级机制
- 超时保护
- 详细的错误日志

#### `transformRewardsData(data, poolId)`

转换 API 响应到标准格式：

```typescript
function transformRewardsData(data: any, poolId: string): RewardsCampaignData | null
```

**支持的响应格式**:

- ConnectRPC protobuf JSON: `{ rewards: [{...}] }`
- REST API: `{ campaign: {...} }`
- 直接对象: `{ id, boostedApr, ... }`

## 缓存机制

### 缓存配置

- **TTL**: 5 分钟（奖励数据变化不频繁）
- **键格式**: `{chain}:{poolId}`（小写）
- **存储**: 内存 Map（最多 1000 条目）
- **清理**: 自动清理过期条目（超过 2x TTL）

### 缓存管理

```typescript
import { getRewardsCacheStats, clearRewardsCache } from '../services/rewardsService.js'

// 获取缓存统计
const stats = getRewardsCacheStats()
console.log(stats)
// {
//   size: 50,
//   entries: [
//     { key: 'ETHEREUM:0x...', age: 120000, source: 'api' },
//     ...
//   ]
// }

// 清理缓存
clearRewardsCache()
```

## 错误处理

### 错误处理策略

所有错误都被优雅处理，不会抛出异常：

1. **API 不可用**: 返回 `null`
2. **404/400 响应**: 返回 `null`（池可能没有奖励活动）
3. **超时**: 返回 `null`（记录日志）
4. **网络错误**: 返回 `null`（记录日志）
5. **数据转换错误**: 返回 `null`（记录日志）

### 日志级别

- **DEBUG**: 所有 API 调用、缓存操作、数据转换
- **WARN**: API 错误、超时、重试
- **ERROR**: 严重错误（通常不会发生）

## 性能优化

### 缓存性能

- **缓存命中率**: 目标 > 80%
- **缓存查找时间**: < 1ms
- **API 调用频率**: 最多每 5 分钟一次（每个池）

### API 性能

- **响应时间**: 目标 < 2 秒
- **超时设置**: 10 秒
- **重试次数**: 最多 2 次
- **总请求时间**: 最多 ~15 秒（包含重试）

## 测试

### 单元测试示例

```typescript
import { fetchV4PoolRewardsCampaign } from '../services/rewardsService.js'

describe('RewardsService', () => {
  test('should fetch rewards campaign successfully', async () => {
    // 模拟 API 响应
    const result = await fetchV4PoolRewardsCampaign('ETHEREUM', '0x...')
    expect(result).not.toBeNull()
    expect(result?.boostedApr).toBeGreaterThan(0)
  })

  test('should return null when no rewards campaign', async () => {
    const result = await fetchV4PoolRewardsCampaign('ETHEREUM', '0x...')
    expect(result).toBeNull()
  })

  test('should use cache on second call', async () => {
    await fetchV4PoolRewardsCampaign('ETHEREUM', '0x...')
    const start = Date.now()
    await fetchV4PoolRewardsCampaign('ETHEREUM', '0x...')
    const duration = Date.now() - start
    expect(duration).toBeLessThan(10) // 应该很快（缓存命中）
  })
})
```

### 集成测试

```typescript
// 测试完整的 GraphQL 查询
const query = `
  query {
    v4Pool(chain: ETHEREUM, poolId: "0x...") {
      id
      rewardsCampaign {
        id
        boostedApr
      }
    }
  }
`
```

## 故障排除

### 常见问题

#### 1. 总是返回 null

**可能原因**:

- API 未启用（检查 `REWARDS_API_ENABLED`）
- API URL 配置错误（检查 `REWARDS_API_URL`）
- 网络连接问题
- API 端点不存在或格式错误

**解决方法**:

```bash
# 检查日志
grep "Rewards:" server.log | tail -20

# 测试 API 端点
curl -X POST https://api.uniswap.org/v2/pools.v1.PoolsService/GetRewards \
  -H "Content-Type: application/json" \
  -d '{"chainId": 1, "poolId": "0x..."}'
```

#### 2. API 超时

**可能原因**:

- 网络延迟高
- API 服务器负载高
- 超时时间设置太短

**解决方法**:

```env
# 增加超时时间
REWARDS_API_TIMEOUT=20000  # 20秒
```

#### 3. 缓存不生效

**检查方法**:

```typescript
import { getRewardsCacheStats } from '../services/rewardsService.js'
console.log(getRewardsCacheStats())
```

## 监控和调试

### 启用详细日志

在环境变量中设置日志级别：

```env
LOG_LEVEL=debug
```

### 查看 Rewards 相关日志

```bash
# 查看所有 Rewards 日志
grep "Rewards:" server.log

# 查看 API 调用日志
grep "Rewards: Attempting to fetch" server.log

# 查看缓存命中日志
grep "Rewards: Cache HIT" server.log
```

### 性能监控

```typescript
// 在代码中添加性能监控
import { getRewardsCacheStats } from '../services/rewardsService.js'

setInterval(() => {
  const stats = getRewardsCacheStats()
  console.log('Rewards Cache Stats:', {
    size: stats.size,
    avgAge: stats.entries.reduce((sum, e) => sum + e.age, 0) / stats.entries.length,
  })
}, 60000) // 每分钟记录一次
```

## 未来扩展

### 1. 链上合约查询

如果 Uniswap V4 有奖励合约，可以添加直接链上查询：

```typescript
import { ethers } from 'ethers'

async function fetchRewardsFromOnChain(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  // 1. 获取链上 RPC 客户端
  // 2. 调用奖励合约的查询方法
  // 3. 解析链上数据
  // 4. 转换为 RewardsCampaignData 格式
}
```

### 2. 历史事件计算

从历史 modifyLiquidity 事件计算奖励活动：

```typescript
async function calculateRewardsFromEvents(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  // 1. 从 V4 subgraph 查询历史 modifyLiquidity 事件
  // 2. 分析奖励分配模式
  // 3. 计算 APR 和分配情况
  // 4. 返回 RewardsCampaignData
}
```

### 3. 多源数据合并

合并多个数据源的结果，API 优先：

```typescript
async function fetchRewardsFromMultipleSources(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  // 1. 尝试 API（最快）
  const apiData = await fetchRewardsFromAPI(chain, poolId)
  if (apiData) return apiData

  // 2. 如果 API 失败，尝试链上查询
  const onChainData = await fetchRewardsFromOnChain(chain, poolId)
  if (onChainData) return onChainData

  // 3. 如果都失败，尝试历史事件计算
  return await calculateRewardsFromEvents(chain, poolId)
}
```

## 相关文档

- [V4 Subgraph Schema](./packages/uniswap-v4-subgraph/schema.graphql)
- [GraphQL Schema](./server/src/graphql/schema.ts)
- [V4Pool Resolver](./server/src/graphql/resolvers/V4PoolResolver.ts)
- [Rewards Service](./server/src/graphql/services/rewardsService.ts)

## 更新日志

- **2024-01-XX**: 初始实现
  - 支持 Uniswap Pools API v2
  - 实现 ConnectRPC 和 REST 端点支持
  - 实现缓存机制（5分钟 TTL）
  - 添加错误处理和重试
  - 支持多种 API 响应格式
