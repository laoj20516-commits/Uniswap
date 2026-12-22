# 服务器启动流程

## 📚 文档索引

| 文档 | 说明 |
| ------ | ------ |
| [docs/LOCAL_DATA_TIERS.md](docs/LOCAL_DATA_TIERS.md) | 本地数据分档 `LOCAL_DATA_TIER` 与档 B 数据源 |
| [docs/EXPLORE_STATS_OPERATIONS.md](docs/EXPLORE_STATS_OPERATIONS.md) | Explore Stats 运维：单链 vs `ALL_NETWORKS`、缓存分桶、TTL、性能收窄与 `.env.defaults` 对照 |
| [docs/EXPLORE_LOCAL_DATA_PARITY.md](docs/EXPLORE_LOCAL_DATA_PARITY.md) | Explore 本地数据与图表预期 |
| [docs/CONVERSION_PROXY_CONNECTRPC.md](docs/CONVERSION_PROXY_CONNECTRPC.md) | Conversion Proxy ConnectRPC 路由、ProxyRequest、配置与集成测试命令 |

## 🚀 启动命令

### 开发环境

```bash
yarn start
```

### 生产环境

```bash
yarn start:prod
```

## 📋 启动流程

### 1. 预启动脚本 (prestart)

当运行 `yarn start` 时，会自动执行以下步骤：

```bash
yarn prestart
# ↓
yarn sync:subgraph && yarn sync:graphql && yarn config:validate
```

#### 步骤详解

1. **同步子图配置** (`yarn sync:subgraph`)
   - 同步 `.subgraph-env` 到 `.env` 文件
   - 确保环境变量一致

2. **同步 GraphQL 配置** (`yarn sync:graphql`)
   - 更新 `.env` 和 `.env.production` 中的 GraphQL 配置
   - 使用自部署子图：`http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local`
   - 不使用官方子图，完全自主可控

3. **验证配置** (`yarn config:validate`)
   - 检查环境变量配置
   - 验证 GraphQL 客户端配置
   - 确保系统准备就绪

### 2. 启动服务器

预启动脚本完成后，启动主服务器：

```bash
tsx src/index.ts
```

## 🔧 配置详情

### 环境变量同步

#### 开发环境 (`.env`)

```env
# GraphQL 子图配置
# 使用自部署的 Graph Node 子图，不使用官方子图
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
THEGRAPH_API_KEY=
```

#### 生产环境 (`.env.production`)

```env
# GraphQL 子图配置
# 生产环境：使用服务器自部署子图
# 使用自部署的 Graph Node 子图，不使用官方子图
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
THEGRAPH_API_KEY=
```

### 域名配置

根据 `scripts/sync-domain-env.js` 配置：

- **域名**: <https://careervie.net>
- **API 基础路径**: /api
- **前端 URL**: <https://careervie.net>

## 📊 启动日志示例

```
🔄 开始同步 GraphQL 配置（自部署子图）...

✅ 已更新 .env (development)
   URL: http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
✅ 已更新 .env.production (production)
   URL: http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local

📋 配置说明:
   - 开发环境: 使用本地 docker-compose 部署的 Graph Node
   - 生产环境: 使用服务器自部署的 Graph Node
   - 不使用官方子图，完全自主可控
   - 域名: https://careervie.net

✅ GraphQL 配置同步完成！

🔍 Validating configuration...

🔧 Configuration loaded:
   Environment: development
   Port: 4000
   Domain: http://localhost:3000
   API Key: ❌ Not configured
   Cache: ✅ Enabled
   GraphQL: https://interface.gateway.uniswap.org/v1/graphql

✅ Configuration validation passed!

📋 Configuration Summary:
   Environment: development
   Server Port: 4000
   Domain: http://localhost:3000
   API Key Status: ❌ Not configured
   Cache: ✅ Enabled
   GraphQL Endpoint: https://interface.gateway.uniswap.org/v1/graphql

🔧 Feature Flags:
   Mock Trading: ❌ Disabled
   Compression: ✅ Enabled
   Rate Limiting: ✅ Enabled

🎉 System is ready to start!

[INFO] Server starting on port 4000...
[INFO] GraphQL client initialized
[INFO] Database connection established
[INFO] Redis cache connected
[INFO] All routes registered
[INFO] Server ready!
```

## 🔍 验证启动

### 1. 检查端口

```bash
# Windows
netstat -ano | findstr :4000

# Linux/Mac
netstat -tlnp | grep :4000
```

### 2. 测试 API

```bash
# 测试健康检查
Invoke-WebRequest -Uri http://localhost:4000/api/health

# 测试统计接口
Invoke-WebRequest -Uri http://localhost:4000/api/stats/overview
```

### 3. 检查日志

```bash
# 查看服务器日志
# 日志会显示在控制台中
```

## 🛠️ 故障排除

### 1. 端口被占用

```bash
# 查找占用端口的进程
netstat -ano | findstr :4000

# 终止进程
taskkill /PID <进程ID> /F
```

### 2. 配置同步失败

```bash
# 手动同步配置
yarn sync:graphql

# 验证配置
yarn config:validate
```

### 3. GraphQL 连接失败

```bash
# 检查 Graph Node 是否运行
docker-compose ps

# 测试子图连接
curl -X POST http://localhost:8000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'
```

## ✅ 启动检查清单

- [x] 预启动脚本执行成功
- [x] GraphQL 配置同步完成
- [x] 环境变量验证通过
- [x] 服务器在端口 4000 启动
- [x] 数据库连接正常
- [x] GraphQL 客户端初始化成功
- [x] API 接口响应正常

## 🎉 总结

**启动流程已完全自动化！**

1. **一键启动** - `yarn start` 自动执行所有配置同步
2. **配置验证** - 启动前自动验证所有配置
3. **自部署子图** - 使用本地 Graph Node，不依赖官方服务
4. **域名集成** - 与 careervie.net 完美集成

**现在每次启动服务器都会自动确保配置是最新的！** 🚀
