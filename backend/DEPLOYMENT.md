# Uniswap 图片生成系统部署指南

## 系统架构

本系统实现了完整的 Uniswap 池子和代币图片生成功能，包含以下特性：

### 🚀 核心功能

- **缓存优先**: 本地文件系统缓存，减少重复请求
- **官方代理**: 优先从 Uniswap 官方 API 获取图片
- **GitHub 兜底**: 官方 API 失败时从 GitHub 镜像获取
- **本地生成**: 使用 node-canvas 生成与官方一致的图片
- **错误降级**: 最终降级到错误图片，确保用户体验

### 📊 数据流程

```
请求 → 缓存检查 → 官方代理 → GitHub 兜底 → 本地生成 → 错误图片
  ↓        ↓         ↓          ↓         ↓         ↓
  命中     未命中     成功       成功      成功      降级
```

## 环境配置

### 1. 环境变量

复制 `env.example` 到 `.env` 并配置：

```bash
# 服务器配置
PORT=4000
NODE_ENV=production

# Uniswap API 配置
REACT_APP_UNISWAP_BASE_API_URL=https://interface.gateway.uniswap.org
UNISWAP_API_KEY=your_uniswap_api_key_here

# 域名配置
DOMAIN=careervie.net
PROTOCOL=https

# 缓存配置
CACHE_ENABLED=true
CACHE_TTL=3600
```

### 2. 依赖安装

```bash
cd server
yarn install
```

### 3. 字体和资源

系统会自动下载必要的资源：

- Inter 字体文件
- Uniswap 水印图片

## 部署步骤

### 1. 宝塔面板配置

#### 前端静态文件

- 网站根目录: `/www/wwwroot/careervie.net`
- 静态文件来源: 前端构建产物

#### 后端 API 代理

在 Nginx 配置中添加：

```nginx
# API 代理到后端
location /api/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    
    # 图片缓存
    location ~* \.(png|jpg|jpeg|gif|svg)$ {
        expires 1h;
        add_header Cache-Control "public, immutable";
    }
}
```

### 2. PM2 进程管理

#### 启动脚本

```bash
cd /www/wwwroot/careervie.net/server
pm2 start ecosystem.config.cjs
```

#### 监控命令

```bash
pm2 status
pm2 logs uniswap-image-api
pm2 restart uniswap-image-api
```

### 3. 缓存目录权限

确保缓存目录可写：

```bash
chmod 755 /www/wwwroot/careervie.net/server/cache
chmod 755 /www/wwwroot/careervie.net/server/cache/pool-images
chmod 755 /www/wwwroot/careervie.net/server/cache/token-images
```

## API 接口

### 池子图片

```
GET /api/image/pools/{network}/{address}
```

### 代币图片

```
GET /api/image/tokens/{network}/{address}
```

### 池子数据

```
GET /api/image/pools/{network}/{address}/data
```

### 代币数据

```
GET /api/image/tokens/{network}/{address}/data
```

## 测试验证

### 1. 健康检查

```bash
curl http://localhost:4000/health
```

### 2. 图片生成测试

```bash
node test-image-api.js
```

### 3. 手动测试

```bash
# 池子图片
curl -o test-pool.png "http://localhost:4000/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8"

# 代币图片
curl -o test-token.png "http://localhost:4000/api/image/tokens/ethereum/0xa0b86a33e6441b8c4c8c0b8c4c8c0b8c4c8c0b8c"
```

## 监控和维护

### 1. 日志监控

```bash
# 实时日志
pm2 logs uniswap-image-api --lines 100

# 错误日志
pm2 logs uniswap-image-api --err --lines 50
```

### 2. 缓存管理

```bash
# 查看缓存大小
du -sh cache/pool-images cache/token-images

# 清理缓存
rm -rf cache/pool-images/* cache/token-images/*
```

### 3. 性能监控

- 响应时间: 通常 < 500ms (缓存命中)
- 成功率: > 99% (多级降级保证)
- 缓存命中率: > 80% (热门池子/代币)

## 故障排除

### 1. 图片生成失败

- 检查 canvas 依赖是否正确安装
- 验证字体文件是否存在
- 查看错误日志: `pm2 logs uniswap-image-api --err`

### 2. API 请求失败

- 检查网络连接
- 验证 API Key 配置
- 确认 GraphQL 端点可访问

### 3. 缓存问题

- 检查缓存目录权限
- 验证磁盘空间
- 重启服务: `pm2 restart uniswap-image-api`

## 性能优化

### 1. 缓存策略

- 热门池子/代币优先缓存
- 定期清理过期缓存
- 使用 CDN 加速

### 2. 并发处理

- 图片生成异步处理
- 请求队列管理
- 超时控制

### 3. 资源优化

- 图片压缩
- 字体文件优化
- 内存使用监控

## 安全考虑

### 1. API 限制

- 请求频率限制
- 文件大小限制
- 恶意请求过滤

### 2. 数据验证

- 地址格式验证
- 网络参数检查
- 输入数据清理

### 3. 错误处理

- 敏感信息不暴露
- 统一错误响应
- 日志脱敏处理
