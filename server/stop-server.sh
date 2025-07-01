#!/bin/bash

echo "停止 Uniswap 服务器..."

# 停止 PM2 进程
pm2 stop uniswap-server

# 删除 PM2 进程
pm2 delete uniswap-server

echo "服务器已停止！" 