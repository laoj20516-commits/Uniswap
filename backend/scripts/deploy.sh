#!/bin/bash

# 生产环境部署脚本
set -e

echo "🚀 开始部署 Uniswap 接口后端..."

# 1. 检查环境变量
if [ ! -f .env.production ]; then
    echo "❌ 错误: .env.production 文件不存在"
    echo "💡 请复制 env.production.template 为 .env.production 并配置实际值"
    exit 1
fi

# 2. 安装依赖
echo "📦 安装生产依赖..."
npm ci --only=production

# 3. 构建项目
echo "🔨 构建项目..."
npm run build

# 4. 创建日志目录
echo "📁 创建日志目录..."
mkdir -p logs

# 5. 设置文件权限
echo "🔐 设置文件权限..."
chmod 755 dist/
chmod 644 dist/.env.production

# 6. 启动服务
echo "🚀 启动生产服务..."
NODE_ENV=production npm start

echo "✅ 部署完成！" 