# GraphQL 自部署子图配置总结

## 🎯 配置目标

**完全使用自部署的 Graph Node 子图，不使用官方 Uniswap 子图**

- ✅ 数据完全自主可控
- ✅ 无官方限制和限流
- ✅ 开发/生产环境一致
- ✅ 域名：<https://careervie.net>

## 📋 当前配置

### 开发环境 (`.env`)

```env
# GraphQL 子图配置
# 使用自部署的 Graph Node 子图，不使用官方子图
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
THEGRAPH_API_KEY=
```

### 生产环境 (`.env.production`)

```env
# GraphQL 子图配置
# 生产环境：使用服务器自部署子图
# 使用自部署的 Graph Node 子图，不使用官方子图
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
THEGRAPH_API_KEY=
```

## 🔧 核心文件

### 1. 配置管理

- `server/src/config/graphql.ts` - GraphQL 配置管理
- `server/src/graphql/client.ts` - Apollo 客户端配置

### 2. 同步脚本

- `server/scripts/sync-graphql-config.js` - 配置同步脚本
- `server/package.json` - 构建时自动同步

### 3. 数据库配置

- `server/src/ormconfig.ts` - 已注册 TransactionEntity

## 🚀 使用方法

### 自动同步配置

```bash
# 构建时自动同步
yarn build

# 手动同步
yarn sync:graphql

# 直接运行脚本
node scripts/sync-graphql-config.js
```

### 启动服务

```bash
# 1. 启动 Graph Node
cd packages/uniswap-v3-subgraph
docker-compose up -d

# 2. 部署子图
yarn codegen
yarn build
yarn deploy:local

# 3. 启动后端服务
cd server
yarn build
yarn start:prod
```

## 🔍 验证配置

### 1. 检查环境变量

```bash
# 检查开发环境
Get-Content .env | Select-String "SUBGRAPH"

# 检查生产环境
Get-Content .env.production | Select-String "SUBGRAPH"
```

### 2. 测试子图连接

```bash
# 测试 GraphQL 查询
curl -X POST http://localhost:8000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'
```

### 3. 测试后端 API

```bash
# 测试统计接口
Invoke-WebRequest -Uri http://localhost:4000/api/stats/overview

# 测试代币接口
Invoke-WebRequest -Uri http://localhost:4000/api/tokens/list
```

## 📊 部署架构

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   前端应用      │    │   后端服务      │    │   Graph Node    │
│ careervie.net   │◄──►│   API Server    │◄──►│   Subgraph      │
│                 │    │   Port: 4000    │    │   Port: 8000    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

## 🛡️ 安全建议

1. **内网访问**: 生产环境使用内网 IP 访问子图
2. **防火墙**: 限制 8000 端口的访问范围
3. **备份**: 定期备份子图数据
4. **监控**: 设置子图健康状态监控

## 🔄 环境切换

### 开发环境

```env
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
```

### 生产环境（同服务器）

```env
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
```

### 生产环境（分离部署）

```env
UNISWAP_V3_SUBGRAPH_URL=http://192.168.1.100:8000/subgraphs/name/laotl5342/uniswap-v3-local
```

### 生产环境（子域名）

```env
UNISWAP_V3_SUBGRAPH_URL=https://graph.careervie.net/subgraphs/name/laotl5342/uniswap-v3-local
```

## ✅ 验证清单

- [x] GraphQL 客户端配置正确
- [x] 环境变量同步脚本正常
- [x] 数据库实体注册完成
- [x] 构建过程无错误
- [x] 服务器启动正常
- [x] 子图连接测试通过

## 🎉 总结

**你的配置完全正确！**

1. **使用自部署子图** - 完全自主可控，无官方限制
2. **开发/生产一致** - 统一配置，便于调试
3. **自动化同步** - 构建时自动同步配置
4. **域名集成** - 与 careervie.net 完美集成

**现在你的整个系统都使用自部署的 Graph Node 子图，完全独立于官方服务！**
