# Uniswap 接口后端 - 企业级部署指南

## 📋 目录

1. [系统架构](#系统架构)
2. [环境要求](#环境要求)
3. [部署准备](#部署准备)
4. [生产环境部署](#生产环境部署)
5. [监控和运维](#监控和运维)
6. [故障排除](#故障排除)
7. [安全配置](#安全配置)
8. [性能优化](#性能优化)

## 🏗️ 系统架构

### 核心组件

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   前端应用      │    │   API 网关      │    │   后端服务      │
│   (React/Vue)   │◄──►│   (Nginx)       │◄──►│   (Node.js)     │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                                       │
                       ┌─────────────────┐    ┌─────────────────┐
                       │   监控面板      │    │   GraphQL       │
                       │   (Dashboard)   │    │   (Subgraph)    │
                       └─────────────────┘    └─────────────────┘
```

### 技术栈

- **运行时**: Node.js 18+
- **框架**: Express.js
- **进程管理**: PM2
- **日志系统**: Winston + 结构化日志
- **监控**: 自定义监控面板
- **数据库**: PostgreSQL (可选)
- **缓存**: Redis (可选)
- **GraphQL**: Apollo Server
- **认证**: JWT + Session

## 🔧 环境要求

### 最低配置

- **CPU**: 2 核心
- **内存**: 4GB RAM
- **存储**: 20GB SSD
- **网络**: 100Mbps

### 推荐配置

- **CPU**: 4+ 核心
- **内存**: 8GB+ RAM
- **存储**: 50GB+ SSD
- **网络**: 1Gbps

### 软件要求

- **操作系统**: Ubuntu 20.04+ / CentOS 8+ / Windows Server 2019+
- **Node.js**: 18.x 或更高版本
- **PM2**: 最新版本
- **Nginx**: 1.18+ (可选)
- **PostgreSQL**: 13+ (可选)
- **Redis**: 6+ (可选)

## 🚀 部署准备

### 1. 环境变量配置

创建生产环境配置文件 `.env.production`:

```bash
# 服务器配置
NODE_ENV=production
PORT=4000
HOST=0.0.0.0

# 数据库配置
DB_HOST=localhost
DB_PORT=5432
DB_NAME=uniswap_backend
DB_USER=postgres
DB_PASS=your_secure_password

# 会话配置
SESSION_SECRET=your_very_long_random_secret_key
SESSION_MAX_AGE=86400000

# GraphQL 配置
GRAPHQL_ENDPOINT=https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3
GRAPHQL_API_KEY=your_graph_api_key

# 安全配置
CORS_ORIGIN=https://yourdomain.com
RATE_LIMIT_WINDOW=900000
RATE_LIMIT_MAX=100

# 日志配置
LOG_LEVEL=info
LOG_FILE_PATH=logs
LOG_MAX_SIZE=20m
LOG_MAX_FILES=14

# 监控配置
DASHBOARD_PORT=4001
ENABLE_METRICS=true

# 域名配置
DOMAIN=yourdomain.com
PROTOCOL=https

# API 密钥
PERMIT2_API_KEY=your_permit2_api_key
```

### 2. 系统依赖安装

#### Ubuntu/Debian

```bash
# 更新系统
sudo apt update && sudo apt upgrade -y

# 安装 Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# 安装 PM2
sudo npm install -g pm2

# 安装构建工具
sudo apt-get install -y build-essential python3

# 安装 PostgreSQL (可选)
sudo apt-get install -y postgresql postgresql-contrib

# 安装 Redis (可选)
sudo apt-get install -y redis-server
```

#### CentOS/RHEL

```bash
# 安装 Node.js
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo yum install -y nodejs

# 安装 PM2
sudo npm install -g pm2

# 安装构建工具
sudo yum groupinstall -y "Development Tools"
sudo yum install -y python3
```

#### Windows Server

```powershell
# 安装 Node.js (从官网下载)
# https://nodejs.org/

# 安装 PM2
npm install -g pm2

# 安装构建工具
npm install -g windows-build-tools
```

## 🚀 生产环境部署

### 方法一：使用部署脚本 (推荐)

#### Linux/macOS

```bash
# 1. 设置环境变量
export DEPLOY_HOST="your-server-ip"
export DB_HOST="localhost"
export DB_PASS="your_db_password"
export SESSION_SECRET="your_session_secret"
export DOMAIN="yourdomain.com"

# 2. 运行部署脚本
chmod +x scripts/deploy-production.sh
./scripts/deploy-production.sh
```

#### Windows

```powershell
# 1. 设置环境变量
$env:DEPLOY_HOST = "your-server-ip"
$env:DB_HOST = "localhost"
$env:DB_PASS = "your_db_password"
$env:SESSION_SECRET = "your_session_secret"
$env:DOMAIN = "yourdomain.com"

# 2. 运行部署脚本
.\scripts\deploy-production.ps1
```

### 方法二：手动部署

```bash
# 1. 克隆代码
git clone https://github.com/your-repo/uniswap-interface.git
cd uniswap-interface/server

# 2. 安装依赖
npm ci --only=production

# 3. 构建项目
npm run build

# 4. 配置环境变量
cp env.production.template .env.production
# 编辑 .env.production 文件

# 5. 创建必要目录
mkdir -p logs cache backups

# 6. 启动应用
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup
```

## 📊 监控和运维

### 1. 监控面板

访问监控面板: `http://your-server-ip:4001`

功能包括：
- 实时系统状态
- 内存和CPU使用率
- 请求统计
- 错误日志
- 系统信息

### 2. PM2 管理

```bash
# 查看应用状态
pm2 status

# 查看日志
pm2 logs uniswap-backend

# 重启应用
pm2 restart uniswap-backend

# 停止应用
pm2 stop uniswap-backend

# 监控面板
pm2 monit
```

### 3. 日志管理

日志文件位置：
- `logs/combined.log` - 所有日志
- `logs/error.log` - 错误日志
- `logs/access.log` - 访问日志
- `logs/audit.log` - 审计日志
- `logs/performance.log` - 性能日志

日志轮转配置：
- 最大文件大小: 20MB
- 保留天数: 14天
- 压缩: 启用

### 4. 健康检查

```bash
# API 健康检查
curl http://localhost:4000/api/health

# 监控面板健康检查
curl http://localhost:4001/api/health
```

### 5. 备份策略

```bash
# 自动备份脚本
#!/bin/bash
BACKUP_DIR="/var/backups/uniswap-backend"
DATE=$(date +%Y%m%d_%H%M%S)

# 备份应用文件
tar -czf "$BACKUP_DIR/app_$DATE.tar.gz" /var/www/uniswap-backend

# 备份数据库 (如果使用)
pg_dump uniswap_backend > "$BACKUP_DIR/db_$DATE.sql"

# 清理旧备份 (保留30天)
find $BACKUP_DIR -name "*.tar.gz" -mtime +30 -delete
find $BACKUP_DIR -name "*.sql" -mtime +30 -delete
```

## 🔧 故障排除

### 常见问题

#### 1. 应用启动失败

```bash
# 检查日志
pm2 logs uniswap-backend --lines 50

# 检查端口占用
netstat -tlnp | grep :4000

# 检查环境变量
pm2 env uniswap-backend
```

#### 2. 内存不足

```bash
# 检查内存使用
free -h

# 增加 Node.js 内存限制
pm2 restart uniswap-backend --node-args="--max-old-space-size=4096"
```

#### 3. 数据库连接失败

```bash
# 检查数据库状态
sudo systemctl status postgresql

# 检查连接配置
psql -h localhost -U postgres -d uniswap_backend
```

#### 4. GraphQL 查询失败

```bash
# 检查网络连接
curl -I https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3

# 检查 API 密钥
grep GRAPHQL_API_KEY .env.production
```

### 性能调优

#### 1. Node.js 优化

```bash
# 增加内存限制
export NODE_OPTIONS="--max-old-space-size=4096"

# 启用垃圾回收优化
export NODE_OPTIONS="$NODE_OPTIONS --expose-gc"
```

#### 2. PM2 集群模式

```javascript
// ecosystem.config.cjs
module.exports = {
  apps: [{
    name: 'uniswap-backend',
    script: 'dist/index.js',
    instances: 'max', // 使用所有CPU核心
    exec_mode: 'cluster',
    max_memory_restart: '1G',
    node_args: '--max-old-space-size=4096'
  }]
}
```

#### 3. 缓存优化

```javascript
// 启用 Redis 缓存
const redis = require('redis');
const client = redis.createClient({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379
});
```

## 🔒 安全配置

### 1. 防火墙配置

```bash
# Ubuntu/Debian
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw allow 4000/tcp  # API
sudo ufw enable

# CentOS/RHEL
sudo firewall-cmd --permanent --add-port=22/tcp
sudo firewall-cmd --permanent --add-port=80/tcp
sudo firewall-cmd --permanent --add-port=443/tcp
sudo firewall-cmd --permanent --add-port=4000/tcp
sudo firewall-cmd --reload
```

### 2. SSL/TLS 配置

```bash
# 使用 Let's Encrypt
sudo apt install certbot python3-certbot-nginx

# 获取证书
sudo certbot --nginx -d yourdomain.com

# 自动续期
sudo crontab -e
# 添加: 0 12 * * * /usr/bin/certbot renew --quiet
```

### 3. 安全头配置

```javascript
// 在 Express 应用中添加安全头
const helmet = require('helmet');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));
```

### 4. 环境变量安全

```bash
# 使用强密码生成器
openssl rand -base64 32

# 定期轮换密钥
# 使用密钥管理服务 (AWS KMS, Azure Key Vault)
```

## 📈 性能优化

### 1. 数据库优化

```sql
-- 创建索引
CREATE INDEX idx_tokens_address ON tokens(address);
CREATE INDEX idx_pools_address ON pools(address);
CREATE INDEX idx_transactions_hash ON transactions(hash);

-- 分析查询性能
EXPLAIN ANALYZE SELECT * FROM tokens WHERE address = '0x...';
```

### 2. 缓存策略

```javascript
// 实现多层缓存
const cache = {
  memory: new Map(),
  redis: redisClient,
  
  async get(key) {
    // 1. 检查内存缓存
    if (this.memory.has(key)) {
      return this.memory.get(key);
    }
    
    // 2. 检查 Redis 缓存
    const value = await this.redis.get(key);
    if (value) {
      this.memory.set(key, JSON.parse(value));
      return JSON.parse(value);
    }
    
    return null;
  }
};
```

### 3. 负载均衡

```nginx
# Nginx 配置
upstream backend {
    server 127.0.0.1:4000;
    server 127.0.0.1:4001;
    server 127.0.0.1:4002;
}

server {
    listen 80;
    server_name yourdomain.com;
    
    location / {
        proxy_pass http://backend;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## 📞 支持

### 联系信息

- **技术文档**: [项目 Wiki](https://github.com/your-repo/wiki)
- **问题反馈**: [GitHub Issues](https://github.com/your-repo/issues)
- **紧急联系**: support@yourdomain.com

### 维护计划

- **日常维护**: 每周一次
- **安全更新**: 每月一次
- **性能优化**: 每季度一次
- **版本升级**: 每半年一次

---

**最后更新**: 2024年12月
**版本**: 1.0.0 