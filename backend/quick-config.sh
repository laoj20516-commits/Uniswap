#!/bin/bash

# 快速配置脚本
echo "=== Uniswap 接口快速配置 ==="

# 创建 .env 文件如果不存在
if [ ! -f ".env" ]; then
    echo "创建 .env 文件..."
    cp env.example .env
fi

# 获取服务器 IP
SERVER_IP=$(curl -s ifconfig.me 2>/dev/null || echo "localhost")

echo "检测到服务器 IP: $SERVER_IP"

# 设置默认域名（如果没有提供）
if [ -z "$1" ]; then
    echo "使用默认域名: https://appsuniswap.org"
    DOMAIN="https://appsuniswap.org"
else
    DOMAIN="$1"
fi

echo "配置域名: $DOMAIN"

# 更新 .env 文件
cat > .env << EOF
# 基础配置
NODE_ENV=production
PORT=4000

# 数据库配置
DATABASE_URL=postgresql://postgres:Wa&168168168@localhost:5432/coinbase_db
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USERNAME=postgres
DATABASE_PASSWORD=Wa&168168168
DATABASE_NAME=coinbase_db

# Redis 配置
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# 安全配置
SESSION_SECRET=your-super-secret-session-key-at-least-32-characters-long
API_KEY=your-api-key-here
UNISWAP_X_API_KEY=your-uniswap-x-api-key

# 域名配置
DOMAIN=$DOMAIN
REACT_APP_DOMAIN=$DOMAIN

# 代理配置
PROXY_API_BASE=https://api.1inch.dev
MOCK_TRADING=false

# 日志配置
LOG_LEVEL=info
LOG_FILE=logs/app.log

# 监控配置
ENABLE_METRICS=true
METRICS_PORT=9090

# 缓存配置
CACHE_TTL=3600
STATIC_CACHE_TTL=31536000

# 限流配置
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# 压缩配置
ENABLE_COMPRESSION=true
COMPRESSION_LEVEL=6
EOF

echo "✅ 环境配置已更新"

# 重启服务器
echo "重启服务器..."
pm2 restart uniswap-server
pm2 save

echo ""
echo "=== 配置完成 ==="
echo "域名: $DOMAIN"
echo "服务器 IP: $SERVER_IP"
echo "端口: 4000"
echo ""
echo "请确保你的域名 DNS 已指向: $SERVER_IP"
echo "访问地址: $DOMAIN" 