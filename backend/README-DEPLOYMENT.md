# Uniswap API 部署指南

## 📚 文档索引

| 文档 | 说明 |
| ------ | ------ |
| [../packages/routing-api/README.md](../packages/routing-api/README.md) | Routing API（AWS CDK / Lambda）：含 `ROUTING_API_SIMULATE_DECOMMISSION` 等运维与演练环境变量 |
| [docs/LOCAL_DATA_TIERS.md](docs/LOCAL_DATA_TIERS.md) | 本地数据分档 `LOCAL_DATA_TIER` 与档 B 数据源 |
| [docs/EXPLORE_STATS_OPERATIONS.md](docs/EXPLORE_STATS_OPERATIONS.md) | Explore Stats 运维：单链 vs `ALL_NETWORKS`、缓存分桶、TTL、性能收窄与 env 调优 |
| [docs/EXPLORE_LOCAL_DATA_PARITY.md](docs/EXPLORE_LOCAL_DATA_PARITY.md) | Explore 本地数据与图表预期 |

## 📋 部署前准备

### 1. 服务器环境要求

- Node.js 18+
- PostgreSQL 12+
- PM2 (进程管理)
- Nginx (反向代理)

### 2. 安装必要软件

```bash
# 安装 Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# 安装 PM2
npm install -g pm2

# 安装 PostgreSQL
sudo apt update
sudo apt install postgresql postgresql-contrib

# 安装 Nginx
sudo apt install nginx
```

## 🚀 部署步骤

### 步骤 1: 准备数据库

```bash
# 登录 PostgreSQL
sudo -u postgres psql

# 创建数据库和用户
CREATE DATABASE uniswap_db;
CREATE USER uniswap_user WITH PASSWORD 'your_secure_password';
GRANT ALL PRIVILEGES ON DATABASE uniswap_db TO uniswap_user;
\q
```

### 步骤 2: 上传项目文件

```bash
# 方法1: 使用 SCP
scp -r ./server user@your-server:/tmp/

# 方法2: 使用 Git
git clone https://github.com/your-repo/uniswap-interface.git
cd uniswap-interface/server
```

### 步骤 3: 运行部署脚本

```bash
# 给脚本执行权限
chmod +x deploy.sh

# 运行部署脚本
./deploy.sh
```

### 步骤 4: 配置环境变量

```bash
# 编辑环境变量文件
nano /www/wwwroot/api/.env

# 修改以下关键配置：
# - DB_PASS: 数据库密码
# - SESSION_SECRET: 会话密钥
# - CORS_ORIGIN: 前端域名
```

### 步骤 5: 配置 Nginx

```bash
# 编辑 Nginx 配置
sudo nano /etc/nginx/sites-available/appsuniswap.org

# 添加以下配置到 server 块中：
location /api/ {
    proxy_pass http://localhost:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_cache_bypass $http_upgrade;
}

# 重启 Nginx
sudo systemctl restart nginx
```

### 步骤 6: 启动服务

```bash
# 启动 API 服务
cd /www/wwwroot/api
pm2 start ecosystem.config.js

# 保存 PM2 配置
pm2 save

# 设置开机自启
pm2 startup
```

## 🔧 配置说明

### 环境变量配置 (.env)

```env
NODE_ENV=production
PORT=4000
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASS=your_secure_password_here
DB_NAME=uniswap_db
SESSION_SECRET=your_super_secure_session_secret_here
MOCK_TRADING=false
CORS_ORIGIN=https://appsuniswap.org
LOG_LEVEL=info
```

### PM2 配置 (ecosystem.config.js)

- **instances**: 使用所有CPU核心
- **exec_mode**: 集群模式
- **max_memory_restart**: 内存超限自动重启
- **log_rotate**: 日志轮转配置

## 📊 监控和管理

### 查看服务状态

```bash
# 查看所有服务
pm2 status

# 查看特定服务
pm2 show uniswap-api

# 查看日志
pm2 logs uniswap-api
```

### 服务管理命令

```bash
# 重启服务
pm2 restart uniswap-api

# 停止服务
pm2 stop uniswap-api

# 删除服务
pm2 delete uniswap-api

# 重新加载配置
pm2 reload uniswap-api
```

### 健康检查

```bash
# 检查 API 健康状态
curl http://localhost:4000/health

# 检查 Nginx 代理
curl https://appsuniswap.org/health
```

## 🔒 安全配置

### 1. 防火墙设置

```bash
# 只开放必要端口
sudo ufw allow 22    # SSH
sudo ufw allow 80    # HTTP
sudo ufw allow 443   # HTTPS
sudo ufw enable
```

### 2. SSL 证书配置

```bash
# 安装 Certbot
sudo apt install certbot python3-certbot-nginx

# 获取 SSL 证书
sudo certbot --nginx -d appsuniswap.org
```

### 3. 数据库安全

```bash
# 修改 PostgreSQL 配置
sudo nano /etc/postgresql/12/main/postgresql.conf

# 添加安全配置
listen_addresses = 'localhost'
max_connections = 100
```

## 🆘 故障排除

### 常见问题

1. **端口被占用**

```bash
# 查看端口占用
lsof -i :4000

# 杀死进程
kill -9 <PID>
```

1. **数据库连接失败**

```bash
# 检查数据库状态
sudo systemctl status postgresql

# 检查连接
psql -h localhost -U postgres -d uniswap_db
```

1. **PM2 服务启动失败**

```bash
# 查看详细错误
pm2 logs uniswap-api --lines 100

# 检查环境变量
pm2 env uniswap-api
```

1. **Nginx 代理失败**

```bash
# 检查 Nginx 配置
sudo nginx -t

# 查看 Nginx 错误日志
sudo tail -f /var/log/nginx/error.log
```

### 日志文件位置

- PM2 日志: `/www/wwwroot/api/logs/`
- Nginx 日志: `/var/log/nginx/`
- PostgreSQL 日志: `/var/log/postgresql/`

## 📈 性能优化

### 1. 数据库优化

```sql
-- 创建索引
CREATE INDEX idx_permit_sig_address ON permit_sig(address);
CREATE INDEX idx_permit_sig_chain_id ON permit_sig(chain_id);
```

### 2. PM2 集群优化

```javascript
// 根据 CPU 核心数调整实例数
instances: require('os').cpus().length
```

### 3. Nginx 缓存配置

```nginx
# 静态资源缓存
location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
    expires 1y;
    add_header Cache-Control "public, immutable";
}
```

## 🔄 更新部署

### 1. 代码更新

```bash
# 拉取最新代码
cd /www/wwwroot/api
git pull origin main

# 安装依赖
npm install --production

# 重新构建
npm run build
```

### 2. 重启服务

```bash
# 零停机重启
pm2 reload uniswap-api

# 或者完全重启
pm2 restart uniswap-api
```

### 3. 验证更新

```bash
# 检查服务状态
pm2 status

# 测试 API 接口
curl https://appsuniswap.org/health
```

## 📞 技术支持

如果遇到问题，请检查：

1. 服务状态: `pm2 status`
2. 错误日志: `pm2 logs uniswap-api`
3. 网络连接: `curl localhost:4000/health`
4. 数据库连接: `psql -h localhost -U postgres -d uniswap_db`
