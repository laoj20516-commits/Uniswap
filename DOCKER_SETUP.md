# Docker 环境设置指南

本项目支持使用 Docker Compose 快速搭建完整的开发和生产环境。

## 🚀 快速开始

### 开发环境

```bash
# 使用 PowerShell (Windows)
.\start-dev.ps1

# 或使用 Bash (Linux/Mac)
./start-dev.sh
```

### 生产环境

```bash
# 使用 PowerShell (Windows)
.\start-prod.ps1

# 或使用 Bash (Linux/Mac)
./start-prod.sh
```

## 📁 环境配置文件

- `.env.development` - 开发环境配置
- `.env.production` - 生产环境配置

## 🔧 服务说明

| 服务 | 端口 | 说明 |
|------|------|------|
| nginx | 80 | 反向代理服务器 |
| web | 3000 | Uniswap 前端应用 |
| server | 4000 | 后端 API 服务 |
| graph-node | 8000 | GraphQL 服务 |
| postgres | 5432 | PostgreSQL 数据库 |
| redis | 6379 | Redis 缓存 |
| ipfs | 5001/8080 | IPFS 节点 |
| ethereum | 8545 | 以太坊测试链 |

## 🌍 环境差异

### 开发环境特性
- ✅ 源代码热重载
- ✅ 调试模式启用
- ✅ 所有端口暴露
- ✅ 详细日志输出
- ✅ 模拟交易支持

### 生产环境特性
- ✅ 代码预构建
- ✅ 性能优化
- ✅ 安全配置
- ✅ 日志聚合
- ✅ 负载均衡

## 📝 常用命令

```bash
# 查看服务状态
docker compose ps

# 查看日志
docker compose logs -f [service_name]

# 重启服务
docker compose restart [service_name]

# 停止所有服务
docker compose down

# 清理数据卷
docker compose down -v
```

## 🔍 故障排除

### 端口冲突
如果遇到端口冲突，请检查：
1. 确保端口未被其他应用占用
2. 修改 `.env` 文件中的端口配置

### 构建失败
如果构建失败，请尝试：
```bash
# 清理缓存重新构建
docker compose down
docker system prune -f
docker compose up --build
```

### 数据库连接问题
确保 PostgreSQL 服务完全启动后再启动依赖服务：
```bash
docker compose logs postgres
```

## 📚 更多信息

- [Docker Compose 文档](https://docs.docker.com/compose/)
- [Uniswap 接口文档](https://docs.uniswap.org/)
- [Graph Node 文档](https://thegraph.com/docs/) 