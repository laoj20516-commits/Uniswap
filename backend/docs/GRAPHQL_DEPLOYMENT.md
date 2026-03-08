# GraphQL 自部署子图配置指南

## 概述

本项目使用自部署的 Graph Node 子图，不使用官方 Uniswap 子图，确保数据完全自主可控。

- **域名**: https://careervie.net
- **开发环境**: 本地 docker-compose 部署
- **生产环境**: 服务器自部署
- **优势**: 无官方限制、数据一致性、完全可控

## 配置方案

### 1. 环境变量配置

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
# 使用自部署的 Graph Node 子图，不使用官方子图
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
THEGRAPH_API_KEY=
```

### 2. 部署架构

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   前端应用      │    │   后端服务      │    │   Graph Node    │
│ careervie.net   │◄──►│   API Server    │◄──►│   Subgraph      │
│                 │    │   Port: 4000    │    │   Port: 8000    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

## 部署步骤

### 1. 开发环境部署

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

### 2. 生产环境部署

#### 方案 A: 同服务器部署
```bash
# 在同一台服务器上部署 Graph Node 和后端服务
# 使用 localhost:8000 访问子图
```

#### 方案 B: 分离部署
```bash
# Graph Node 部署在专用服务器
# 后端服务通过内网 IP 访问子图
UNISWAP_V3_SUBGRAPH_URL=http://192.168.1.100:8000/subgraphs/name/laotl5342/uniswap-v3-local
```

#### 方案 C: 子域名部署
```bash
# 使用子域名访问子图
UNISWAP_V3_SUBGRAPH_URL=https://graph.careervie.net/subgraphs/name/laotl5342/uniswap-v3-local
```

### 3. Nginx 配置示例

如果需要通过子域名访问子图：

```nginx
# /etc/nginx/sites-available/graph.careervie.net
server {
    listen 80;
    server_name graph.careervie.net;
    
    location / {
        proxy_pass http://localhost:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 配置同步

### 自动同步
```bash
# 同步 GraphQL 配置
yarn sync:graphql

# 同步域名配置
yarn sync:domain-env
```

### 手动配置
```bash
# 设置子图 URL
node scripts/set-graphql-url.js http://your-subgraph-url

# 检查 Graph Node 健康状态
curl http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
```

## 监控和维护

### 1. 健康检查
```bash
# 检查子图状态
curl -X POST http://localhost:8000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'
```

### 2. 日志监控
```bash
# 查看 Graph Node 日志
docker-compose logs -f graph-node

# 查看子图索引日志
docker-compose logs -f graph-node-indexer
```

### 3. 数据备份
```bash
# 备份 PostgreSQL 数据
pg_dump -h localhost -U postgres -d graph_node > backup.sql

# 备份子图数据
docker exec graph-node-postgres pg_dump -U graph-node -d graph-node > subgraph_backup.sql
```

## 故障排除

### 1. 子图无法访问
```bash
# 检查 Graph Node 是否运行
docker-compose ps

# 检查端口是否开放
netstat -tlnp | grep 8000

# 检查防火墙设置
sudo ufw status
```

### 2. 子图数据不同步
```bash
# 重新部署子图
yarn deploy:local

# 检查索引状态
curl -X POST http://localhost:8000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ indexingStatusForCurrentVersion(subgraphName: \"laotl5342/uniswap-v3-local\") { synced health fatalError { message } chains { chainHeadBlock { number } latestBlock { number } } } }"}'
```

### 3. 性能优化
```bash
# 增加 PostgreSQL 连接数
# 在 docker-compose.yml 中设置
POSTGRES_MAX_CONNECTIONS=200

# 优化 Graph Node 配置
# 在 docker-compose.yml 中设置
GRAPH_NODE_ETHEREUM_POLLING_INTERVAL=1000
```

## 安全建议

1. **内网访问**: 生产环境建议使用内网 IP 访问子图
2. **防火墙**: 限制 8000 端口的访问范围
3. **认证**: 如需外网访问，考虑添加 API Key 认证
4. **备份**: 定期备份子图数据
5. **监控**: 设置子图健康状态监控

## 相关文件

- `server/src/config/graphql.ts` - GraphQL 配置管理
- `server/src/graphql/client.ts` - Apollo 客户端配置
- `server/scripts/sync-graphql-config.js` - 配置同步脚本
- `packages/uniswap-v3-subgraph/docker-compose.yml` - Graph Node 部署配置
- `packages/uniswap-v3-subgraph/subgraph.yaml` - 子图定义

## 更新日志

- 2024-01-XX: 初始配置，使用自部署子图
- 2024-01-XX: 添加健康检查和监控
- 2024-01-XX: 优化部署流程和文档 