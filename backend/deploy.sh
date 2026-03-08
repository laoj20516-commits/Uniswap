#!/bin/bash

echo "=== Uniswap 接口部署脚本 ==="
echo "开始时间: $(date)"
echo ""

# 设置错误时退出
set -e

# 进入项目根目录
cd /www/wwwroot/appsuniswap.org

echo "1. 构建前端..."
yarn workspace @uniswap/interface build

echo "2. 构建后端..."
cd server
yarn build

echo "3. 启动服务器..."
# 如果 PM2 已安装，使用 PM2 启动
if command -v pm2 &> /dev/null; then
    echo "使用 PM2 启动服务器..."
    pm2 start ecosystem.config.cjs --env production
    pm2 save
    echo "PM2 进程已保存"
else
    echo "PM2 未安装，使用 yarn 启动..."
    yarn start:prod &
fi

echo ""
echo "=== 部署完成 ==="
echo "完成时间: $(date)"
echo "服务器地址: http://localhost:4000"
echo ""
echo "查看状态:"
if command -v pm2 &> /dev/null; then
    pm2 status
else
    echo "使用 'ps aux | grep node' 查看进程"
fi 