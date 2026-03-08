#!/bin/bash

# 进入项目目录
cd /www/wwwroot/appsuniswap.org/server

# 检查是否已经运行
if pm2 list | grep -q "uniswap-server"; then
    echo "服务器已经在运行，重启中..."
    pm2 restart uniswap-server
else
    echo "启动服务器..."
    pm2 start ecosystem.config.cjs --env production
fi

# 保存 PM2 配置
pm2 save

# 设置开机自启
pm2 startup

echo "服务器启动完成！"
echo "查看状态: pm2 status"
echo "查看日志: pm2 logs uniswap-server" 