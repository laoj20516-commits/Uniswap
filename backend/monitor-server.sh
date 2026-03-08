#!/bin/bash

echo "=== Uniswap 服务器状态监控 ==="
echo "时间: $(date)"
echo ""

# 检查 PM2 状态
echo "PM2 进程状态:"
pm2 status
echo ""

# 检查内存使用
echo "内存使用情况:"
pm2 monit --no-daemon &
sleep 5
pkill -f "pm2 monit"
echo ""

# 检查日志
echo "最近的错误日志:"
pm2 logs uniswap-server --err --lines 10
echo ""

# 检查端口
echo "端口 4000 状态:"
netstat -tlnp | grep :4000 || echo "端口 4000 未监听"
echo ""

# 检查数据库连接
echo "数据库连接状态:"
curl -s http://localhost:4000/health || echo "健康检查失败"
echo "" 