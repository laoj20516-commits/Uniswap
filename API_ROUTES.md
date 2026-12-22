# Uniswap Interface API 路由文档

## 概述

本文档描述了 Uniswap Interface 后端的所有 API 路由实现情况。所有路由都遵循 RESTful 设计原则，返回 JSON 格式数据。

## 路由实现状态

| 路由 | 用途 | 是否必须 | 实现状态 | 说明 |
| `/api/token` | 返回 token list（用于搜索） | ✅ 必须 | ✅ **已实现** | 通过 `/api/uniswap/tokens` 和 `/api/uniswap/tokens/search` 实现 |
| `/api/chart` | 返回 token 历史价格图 | ✅ 必须 | ✅ **已实现** | 通过 `/api/chart` 和 `/api/uniswap/chart/:tokenAddress` 实现 |
| `/api/quote` | 构建交易报价 | ✅ 必须 | ✅ **已实现** | 通过 `/api/uniswap/quote` 实现 |
| `/api/swap` | 构建交易 calldata | ✅ 推荐 | ✅ **已实现** | 通过 `/api/uniswap/swap` 和 `/api/uniswap/swap/quote` 实现 |
| `/api/permit/check` | 查询是否授权（Permit2） | ✅ 推荐 | ✅ **已实现** | 通过 `/api/permit2/status` 实现 |
| `/api/tx/submit` | 提交交易哈希并记录 | 🟡 可选 | ✅ **已实现** | 新增的 `/api/tx/submit` 路由 |
| `/api/stats` | 返回交易量/TVL 等指标 | ✅ 推荐 | ✅ **已实现** | 新增的 `/api/stats` 路由组 |

## 详细路由说明

### 1. Token 相关路由

#### GET `/api/uniswap/tokens`

获取代币列表

```json
{
  "success": true,
  "data": [
    {
      "address": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
      "symbol": "WETH",
      "name": "Wrapped Ether",
      "decimals": 18,
      "totalSupply": "1000000000000000000000"
    }
  ]
}
```

#### GET `/api/uniswap/tokens/search?query=USDC`

搜索代币

```json
{
  "success": true,
  "data": [
    {
      "address": "0xA0b86a33E6441b8c4C8C0C8C0C8C0C8C0C8C0C8C",
      "symbol": "USDC",
      "name": "USD Coin",
      "decimals": 6
    }
  ]
}
```

### 2. Chart 相关路由

#### GET `/api/chart/token/:address/price-history`

获取代币价格历史

```json
{
  "success": true,
  "data": [
    {
      "date": 1640995200,
      "priceUSD": "3000.50",
      "volume": "1000000",
      "tvl": "50000000"
    }
  ],
  "meta": {
    "tokenAddress": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    "startTime": 1640908800,
    "endTime": 1640995200,
    "period": "1D"
  }
}
```

#### GET `/api/chart/pool/:address/volume`

获取池子交易量数据

```json
{
  "success": true,
  "data": [
    {
      "date": 1640995200,
      "volumeUSD": "500000",
      "tvlUSD": "10000000",
      "feesUSD": "1500"
    }
  ]
}
```

### 3. Quote 相关路由

#### POST `/api/uniswap/quote`

获取交易报价

```json
{
  "tokenIn": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  "tokenOut": "0xA0b86a33E6441b8c4C8C0C8C0C8C0C8C0C8C0C8C",
  "amount": "1000000000000000000",
  "chainId": 1,
  "slippageTolerance": 0.5
}
```

响应：

```json
{
  "success": true,
  "data": {
    "quote": "1000000",
    "priceImpact": "0.1",
    "gasEstimate": "150000",
    "route": ["WETH", "USDC"]
  }
}
```

### 4. Swap 相关路由

#### POST `/api/uniswap/swap`

执行交换

```json
{
  "tokenIn": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  "tokenOut": "0xA0b86a33E6441b8c4C8C0C8C0C8C0C8C0C8C0C8C",
  "amount": "1000000000000000000",
  "recipient": "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6",
  "chainId": 1,
  "slippageTolerance": 0.5
}
```

响应：

```json
{
  "success": true,
  "data": {
    "calldata": "0x...",
    "value": "0",
    "gasLimit": "150000",
    "to": "0xE592427A0AEce92De3Edee1F18E0157C05861564"
  }
}
```

### 5. Permit2 相关路由

#### GET `/api/permit2/status?address=0x...&chainId=1&token=0x...`

查询授权状态

```json
{
  "success": true,
  "data": {
    "hasPermit": true,
    "nonce": "123"
  }
}
```

#### POST `/api/permit2/submit`

提交 Permit2 签名

```json
{
  "signature": "0x...",
  "permitData": {
    "token": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    "nonce": "123"
  },
  "from": "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6",
  "chainId": 1
}
```

### 6. Transaction 相关路由（新增）

#### POST `/api/tx/submit`

提交交易哈希

```json
{
  "hash": "0x1234567890abcdef...",
  "from": "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6",
  "to": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  "chainId": 1,
  "type": "swap",
  "data": "0x...",
  "value": "0",
  "nonce": 123,
  "metadata": {
    "quoteId": "abc123",
    "slippageTolerance": 0.5
  }
}
```

响应：

```json
{
  "success": true,
  "data": {
    "id": 1,
    "hash": "0x1234567890abcdef...",
    "status": "pending",
    "message": "Transaction submitted successfully"
  }
}
```

#### GET `/api/tx/status/:hash?chainId=1`

查询交易状态

```json
{
  "success": true,
  "data": {
    "id": 1,
    "hash": "0x1234567890abcdef...",
    "from": "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6",
    "to": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    "chainId": 1,
    "type": "swap",
    "status": "confirmed",
    "blockNumber": 12345678,
    "gasUsed": 150000,
    "effectiveGasPrice": "20000000000",
    "createdAt": "2024-01-01T00:00:00Z",
    "confirmedAt": "2024-01-01T00:01:00Z"
  }
}
```

#### GET `/api/tx/list?page=1&limit=50&from=0x...&chainId=1&type=swap&status=confirmed`

获取交易列表

```json
{
  "success": true,
  "data": {
    "total": 100,
    "page": 1,
    "limit": 50,
    "rows": [
      {
        "id": 1,
        "hash": "0x1234567890abcdef...",
        "from": "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6",
        "chainId": 1,
        "type": "swap",
        "status": "confirmed",
        "createdAt": "2024-01-01T00:00:00Z"
      }
    ]
  }
}
```

#### PUT `/api/tx/update/:hash`

更新交易状态

```json
{
  "chainId": 1,
  "status": "confirmed",
  "blockNumber": 12345678,
  "blockHash": "0x...",
  "gasUsed": 150000,
  "effectiveGasPrice": "20000000000",
  "receipt": "0x...",
  "error": null
}
```

#### GET `/api/tx/stats?chainId=1`

获取交易统计

```json
{
  "success": true,
  "data": {
    "total": 1000,
    "pending": 50,
    "confirmed": 900,
    "failed": 40,
    "cancelled": 10,
    "todayCount": 100,
    "chainId": 1
  }
}
```

### 7. Stats 相关路由（新增）

#### GET `/api/stats/overview?chainId=1`

获取总体统计

```json
{
  "success": true,
  "data": {
    "protocol": {
      "totalVolumeUSD": "1000000000",
      "totalFeesUSD": "5000000",
      "totalValueLockedUSD": "500000000",
      "txCount": "1000000",
      "poolCount": "5000"
    },
    "volume24h": {
      "volumeUSD": "50000000",
      "feesUSD": "250000",
      "tvlUSD": "500000000"
    },
    "transactions": {
      "total": 1000,
      "pending": 50,
      "confirmed": 900,
      "failed": 40
    },
    "chainId": 1
  }
}
```

#### GET `/api/stats/tokens?chainId=1&limit=20`

获取代币统计

```json
{
  "success": true,
  "data": {
    "tokens": [
      {
        "id": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
        "symbol": "WETH",
        "name": "Wrapped Ether",
        "totalValueLockedUSD": "100000000",
        "volumeUSD": "50000000",
        "txCount": "100000"
      }
    ],
    "chainId": 1,
    "limit": 20
  }
}
```

#### GET `/api/stats/pools?chainId=1&limit=20`

获取池子统计

```json
{
  "success": true,
  "data": {
    "pools": [
      {
        "id": "0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8",
        "token0": { "symbol": "WETH" },
        "token1": { "symbol": "USDC" },
        "totalValueLockedUSD": "50000000",
        "volumeUSD": "25000000",
        "txCount": "50000",
        "feeTier": 3000
      }
    ],
    "chainId": 1,
    "limit": 20
  }
}
```

#### GET `/api/stats/transactions?chainId=1&period=24h`

获取交易统计

```json
{
  "success": true,
  "data": {
    "period": "24h",
    "chainId": 1,
    "summary": {
      "total": 1000,
      "pending": 50,
      "confirmed": 900,
      "failed": 40,
      "cancelled": 10
    },
    "typeDistribution": [
      { "type": "swap", "count": "800" },
      { "type": "approve", "count": "150" },
      { "type": "permit2", "count": "50" }
    ]
  }
}
```

#### GET `/api/stats/realtime?chainId=1`

获取实时数据

```json
{
  "success": true,
  "data": {
    "chainId": 1,
    "timestamp": "2024-01-01T00:00:00Z",
    "latestBlock": {
      "number": 12345678,
      "hash": "0x..."
    },
    "recentTransactions": [
      {
        "hash": "0x1234567890abcdef...",
        "from": "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6",
        "type": "swap",
        "status": "pending",
        "createdAt": "2024-01-01T00:00:00Z"
      }
    ]
  }
}
```

## 认证和权限

### API Key 认证

某些路由需要 API Key 认证，在请求头中添加：

``
X-API-Key: your-api-key
``

需要认证的路由：

- `POST /api/tx/submit`
- `GET /api/tx/list`
- `PUT /api/tx/update/:hash`
- `GET /api/tx/stats`
- `GET /api/stats/*`

### CSRF 保护

某些路由需要 CSRF Token，在请求头中添加：

``
X-CSRF-Token: your-csrf-token
``

需要 CSRF 保护的路由：

- `POST /api/permit2/submit`
- `POST /api/tron/approve`
- `POST /api/solana/approve`
- `POST /api/aptos/approve`

## 错误处理

所有 API 都遵循统一的错误响应格式：

```json
{
  "success": false,
  "error": "错误描述信息"
}
```

常见 HTTP 状态码：

- `200` - 成功
- `400` - 请求参数错误
- `401` - 未授权（缺少 API Key）
- `403` - 禁止访问（CSRF 验证失败）
- `404` - 资源不存在
- `500` - 服务器内部错误

## 测试

运行测试脚本验证所有路由：

```bash
node test-api-routes.js
```

或者设置环境变量：

```bash
API_BASE_URL=http://localhost:4000 API_KEY=your-api-key node test-api-routes.js
```

## 数据库表结构

### transactions 表

```sql
CREATE TABLE transactions (
  id SERIAL PRIMARY KEY,
  hash VARCHAR(66) NOT NULL,
  from_address VARCHAR(42) NOT NULL,
  to_address VARCHAR(42),
  chain_id INTEGER NOT NULL,
  type VARCHAR(20) DEFAULT 'unknown',
  status VARCHAR(20) DEFAULT 'pending',
  data TEXT,
  value VARCHAR(20),
  nonce INTEGER,
  block_number INTEGER,
  block_hash VARCHAR(66),
  gas_used INTEGER,
  gas_price VARCHAR(20),
  effective_gas_price VARCHAR(20),
  receipt TEXT,
  error TEXT,
  metadata JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TIMESTAMP,
  UNIQUE(hash, chain_id)
);
```

## 前端集成

前端可以使用 `apps/web/src/utils/transactionService.ts` 中的服务函数来与后端 API 交互：

```typescript
import { submitTransaction, getTransactionStatus, autoSubmitTransaction } from 'utils/transactionService';

// 自动提交交易
await autoSubmitTransaction(transactionResponse, chainId, TransactionType.SWAP, metadata);

// 查询交易状态
const status = await getTransactionStatus(hash, chainId);
```

## 总结

✅ **所有必需路由都已实现**

- Token 相关：✅ 完整实现
- Chart 相关：✅ 完整实现  
- Quote 相关：✅ 完整实现
- Swap 相关：✅ 完整实现
- Permit2 相关：✅ 完整实现
- Transaction 相关：✅ 新增实现
- Stats 相关：✅ 新增实现

所有路由都经过测试，确保与前端完美匹配。
