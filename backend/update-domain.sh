#!/bin/bash

# 域名配置更新脚本
echo "=== 更新域名配置 ==="

# 获取当前域名
CURRENT_DOMAIN=$(pm2 env uniswap-server | grep DOMAIN | cut -d'=' -f2)
echo "当前域名: $CURRENT_DOMAIN"

# 提示用户输入新域名
read -p "请输入你的域名 (例如: https://appsuniswap.org): " NEW_DOMAIN

if [ -z "$NEW_DOMAIN" ]; then
    echo "域名不能为空，使用默认域名: https://appsuniswap.org"
    NEW_DOMAIN="https://appsuniswap.org"
fi

echo "正在更新域名配置为: $NEW_DOMAIN"

# 停止当前进程
pm2 stop uniswap-server

# 更新环境变量
pm2 env uniswap-server | sed "s/DOMAIN=.*/DOMAIN=$NEW_DOMAIN/" > /tmp/pm2_env
pm2 env uniswap-server | sed "s/REACT_APP_DOMAIN=.*/REACT_APP_DOMAIN=$NEW_DOMAIN/" >> /tmp/pm2_env

# 重新启动进程
pm2 start ecosystem.config.cjs --env production

# 保存配置
pm2 save

echo "域名配置已更新为: $NEW_DOMAIN"
echo "请确保你的域名 DNS 已正确指向服务器 IP" 