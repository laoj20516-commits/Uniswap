#!/bin/sh
set -e

# 仅第一次运行时初始化
[ -f /data/ipfs/config ] || ipfs init

# 跨域配置
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '["*"]'
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '["PUT","POST","GET"]'
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Headers '["Authorization"]'

# 绑定 API 到所有接口（默认只在 127.0.0.1）
ipfs config --json Addresses.API '"/ip4/0.0.0.0/tcp/5001"'

# 绑定 Gateway 到所有接口
ipfs config --json Addresses.Gateway '["/ip4/0.0.0.0/tcp/8080"]'

# 启动 daemon 并自动迁移旧 repo
exec ipfs daemon --migrate=true
