# Uniswap 图片生成 API

这是一个完整的 Uniswap 图片生成后端服务，支持多级兜底、缓存和本地生成。

## 功能特性

### 🎯 核心功能
- **池子图片生成**: 支持官方代理 + GitHub 兜底 + 本地生成 + 错误降级
- **Token Logo 获取**: 多级兜底 (Uniswap CDN → GitHub → TrustWallet → SVG 占位符)
- **池子 Banner 生成**: 使用 The Graph + CoinGecko + 多级 logo 兜底
- **Token 信息查询**: CoinGecko + 链上合约读取兜底
- **批量 Token 信息**: 支持批量查询多个 token 信息

### 🔄 兜底策略
1. **官方 API 代理** (优先)
2. **GitHub 静态资源** (兜底)
3. **本地生成** (降级)
4. **错误图片** (最终兜底)

### 💾 缓存机制
- 文件系统缓存
- 自动缓存管理
- 可配置缓存时间

## API 端点

### 1. 池子图片生成
```
GET /api/image/pools/:network/:address
```

**参数:**
- `network`: 网络名称 (ethereum, polygon, bsc 等)
- `address`: 池子合约地址

**响应:** PNG 图片

**兜底链路:**
1. 官方 Uniswap API
2. GitHub 静态资源
3. 本地生成
4. 错误图片

### 2. Token Logo 获取
```
GET /api/image/tokens/:network/:address
```

**参数:**
- `network`: 网络名称
- `address`: Token 合约地址

**响应:** PNG 图片

**兜底链路:**
1. Uniswap CDN
2. GitHub 静态资源
3. TrustWallet 资产
4. SVG 占位符

### 3. 池子 Banner 生成
```
GET /api/image/pools/:network/:address/banner
```

**参数:**
- `network`: 网络名称
- `address`: 池子合约地址

**响应:** PNG 图片 (1200x630)

**数据来源:**
- The Graph 子图 (池子数据)
- CoinGecko API (Token 信息)
- 多级 logo 兜底

### 4. Token 信息查询
```
GET /api/image/tokens/:network/:address/info
```

**参数:**
- `network`: 网络名称
- `address`: Token 合约地址

**响应:**
```json
{
  "address": "0x...",
  "symbol": "USDC",
  "name": "USD Coin",
  "decimals": 6,
  "logoUrl": "https://...",
  "price": 1.0,
  "marketCap": 25000000000,
  "volume24h": 1000000000
}
```

**兜底链路:**
1. CoinGecko API
2. 链上合约读取
3. 基础信息

### 5. 批量 Token 信息
```
POST /api/image/tokens/:network/batch
```

**请求体:**
```json
{
  "addresses": [
    "0x6b175474e89094c44da98b954eedeac495271d0f",
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
  ]
}
```

**响应:** Token 信息数组

### 6. 池子数据查询
```
GET /api/image/pools/:network/:address/data
```

**参数:**
- `network`: 网络名称
- `address`: 池子合约地址

**响应:** 池子详细数据 (来自 The Graph)

## 环境变量配置

### 必需配置
```bash
# 服务器配置
PORT=4000
NODE_ENV=production

# 域名配置
DOMAIN=careervie.net
API_URL=https://careervie.net/api
```

### 可选配置
```bash
# Uniswap API Key (可选，有免费兜底)
UNISWAP_API_KEY=your_api_key_here

# RPC 端点 (用于链上读取)
ETHEREUM_RPC_URL=https://eth-mainnet.alchemyapi.io/v2/your_key
POLYGON_RPC_URL=https://polygon-rpc.com
BSC_RPC_URL=https://bsc-dataseed.binance.org
```

## 部署说明

### 1. 安装依赖
```bash
yarn install
```

### 2. 配置环境变量
```bash
cp .env.example .env
# 编辑 .env 文件
```

### 3. 启动服务
```bash
# 开发模式
yarn dev

# 生产模式
yarn start
```

### 4. PM2 部署
```bash
# 安装 PM2
npm install -g pm2

# 启动服务
pm2 start ecosystem.config.cjs

# 查看状态
pm2 status

# 查看日志
pm2 logs
```

## Nginx 配置

```nginx
server {
    listen 80;
    server_name careervie.net;
    
    # 前端静态文件
    location / {
        root /www/wwwroot/careervie.net;
        try_files $uri $uri/ /index.html;
    }
    
    # API 代理
    location /api/ {
        proxy_pass http://localhost:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 测试

### 运行测试脚本
```bash
node test-api.js
```

### 手动测试
```bash
# 测试池子图片
curl -o pool.png "http://localhost:4000/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8"

# 测试 Token 信息
curl "http://localhost:4000/api/image/tokens/ethereum/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/info"

# 测试池子 Banner
curl -o banner.png "http://localhost:4000/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8/banner"
```

## 性能优化

### 缓存策略
- **图片缓存**: 1小时 (3600秒)
- **错误图片缓存**: 5分钟 (300秒)
- **文件系统缓存**: 自动管理

### 兜底优化
- **并发请求**: 同时尝试多个数据源
- **超时控制**: 5秒超时，避免长时间等待
- **错误处理**: 优雅降级，确保服务可用

### 监控建议
- 监控 API 响应时间
- 监控缓存命中率
- 监控兜底使用情况
- 监控错误率

## 故障排除

### 常见问题

1. **图片生成失败**
   - 检查网络连接
   - 检查依赖安装
   - 查看错误日志

2. **缓存不生效**
   - 检查缓存目录权限
   - 检查磁盘空间
   - 重启服务

3. **兜底链路失效**
   - 检查外部 API 状态
   - 检查网络代理设置
   - 查看详细错误日志

### 日志级别
- `[CACHE]`: 缓存相关
- `[PROXY]`: 代理相关
- `[FALLBACK]`: 兜底相关
- `[LOCAL]`: 本地生成
- `[TOKEN]`: Token 相关
- `[BANNER]`: Banner 生成

## 扩展功能

### 支持的网络
- Ethereum (主网)
- Polygon
- BSC
- Arbitrum
- Optimism
- Base
- Avalanche
- Celo

### 可扩展功能
- Redis 缓存
- CDN 集成
- 图片压缩
- WebP 格式支持
- 更多网络支持 
