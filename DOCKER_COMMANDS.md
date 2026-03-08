# Docker 查询命令参考

## 🔧 快速修复 PATH 问题

如果遇到 `docker: 无法识别` 错误，先运行：

```powershell
$env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"
```

永久添加到 PATH（需要管理员权限）：

```powershell
[Environment]::SetEnvironmentVariable("Path", $env:Path + ";C:\Program Files\Docker\Docker\resources\bin", "User")
```

---

## 📊 基础查询命令

### 1. 查看容器状态

```powershell
# 查看所有运行中的容器
docker ps

# 查看所有容器（包括已停止）
docker ps -a

# 查看特定服务的容器
docker ps | findstr graph
docker ps | findstr subgraph
```

### 2. 查看容器详细信息

```powershell
# 查看容器详细信息
docker inspect graph-node

# 查看容器健康状态
docker inspect graph-node | findstr Health -A 10
```

---

## 🔍 子图相关查询

### 3. 查看子图服务日志

```powershell
# Graph-Node 实时日志
docker logs -f my-uniswap-interface-main-graph-node-1

# Subgraph-Deployer 实时日志
docker logs -f my-uniswap-interface-main-subgraph-deployer-1

# 查看最近 50 行日志
docker logs --tail 50 my-uniswap-interface-main-graph-node-1

# 查看最近 1 小时的日志
docker logs --since 1h my-uniswap-interface-main-graph-node-1
```

### 4. 测试子图 GraphQL 端点

#### 健康检查

```powershell
$body = @{
    query = "{ _meta { block { number } } }"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body
```

#### 查询代币列表

```powershell
$body = @{
    query = "query { tokens(first: 10, orderBy: totalValueLockedUSD, orderDirection: desc) { id symbol name decimals totalValueLockedUSD } }"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body
```

#### 查询池子信息

```powershell
$body = @{
    query = "query { pools(first: 5, orderBy: totalValueLockedUSD, orderDirection: desc) { id token0 { symbol } token1 { symbol } totalValueLockedUSD } }"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body
```

---

## 🛠️ 容器管理命令

### 5. 重启服务

```powershell
# 重启单个容器
docker restart my-uniswap-interface-main-graph-node-1

# 重启所有服务
docker-compose restart

# 停止并重新启动
docker-compose down
docker-compose up -d
```

### 6. 进入容器内部

```powershell
# 进入 graph-node 容器
docker exec -it my-uniswap-interface-main-graph-node-1 sh

# 进入 subgraph-deployer 容器
docker exec -it my-uniswap-interface-main-subgraph-deployer-1 sh

# 执行单个命令
docker exec my-uniswap-interface-main-graph-node-1 echo "Hello"
```

---

## 📈 监控和诊断

### 7. 查看资源使用

```powershell
# 实时监控所有容器资源
docker stats

# 监控特定容器
docker stats my-uniswap-interface-main-graph-node-1 my-uniswap-interface-main-subgraph-deployer-1

# 查看容器资源限制
docker stats --no-stream
```

### 8. 检查网络

```powershell
# 查看 Docker 网络
docker network ls

# 查看网络详情
docker network inspect my-uniswap-interface-main_default

# 测试容器间连接
docker exec my-uniswap-interface-main-graph-node-1 ping -c 3 postgres
```

### 9. 检查端口占用

```powershell
# 检查特定端口
netstat -ano | findstr :8000
netstat -ano | findstr :8001
netstat -ano | findstr :5432

# 查看所有 Docker 容器端口映射
docker ps --format "table {{.Names}}\t{{.Ports}}"
```

---

## 🔄 子图部署相关

### 10. 检查子图部署状态

```powershell
# 查询已部署的子图
$body = @{
    query = "{ subgraphs { id displayName } }"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8001" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body

# 查询特定子图同步状态
$body = @{
    query = "query { subgraph(name: `"uniswap/uniswap-v3`") { id synced } }"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8001" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body
```

### 11. 重新部署子图

```powershell
# 进入 subgraph-deployer 容器并重新部署
docker exec -it my-uniswap-interface-main-subgraph-deployer-1 sh
cd /app/subgraph
graph deploy --node http://graph-node:8000 --ipfs http://ipfs:5001 uniswap/uniswap-v3
```

---

## 🚀 快速诊断脚本

使用项目根目录的 `check-subgraph.ps1` 脚本：

```powershell
.\check-subgraph.ps1
```

这个脚本会自动检查：

- ✅ 容器状态
- ✅ 端口占用
- ✅ 子图健康检查
- ✅ 代币数据查询
- ✅ 最新日志

---

## 📝 常用组合命令

### 一键查看所有子图相关信息

```powershell
Write-Host "=== 容器状态 ===" -ForegroundColor Green
docker ps --format "table {{.Names}}\t{{.Status}}" | findstr graph

Write-Host "`n=== Graph-Node 日志（最近10行）===" -ForegroundColor Green
docker logs --tail 10 my-uniswap-interface-main-graph-node-1

Write-Host "`n=== 测试子图端点 ===" -ForegroundColor Green
$body = @{ query = "{ _meta { block { number } } }" } | ConvertTo-Json
try {
    $r = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" -Method POST -ContentType "application/json" -Body $body
    Write-Host "✅ 子图正常: Block $($r.data._meta.block.number)" -ForegroundColor Green
} catch {
    Write-Host "❌ 子图异常: $_" -ForegroundColor Red
}
```

---

## ⚠️ 常见问题

### Docker 命令无法识别

```powershell
# 临时解决
$env:PATH += ";C:\Program Files\Docker\Docker\resources\bin"

# 永久解决（需要重启 PowerShell）
[Environment]::SetEnvironmentVariable("Path", $env:Path + ";C:\Program Files\Docker\Docker\resources\bin", "User")
```

### 子图查询返回空数据

- 检查子图是否正在同步：查看 Graph-Node 日志
- 检查子图是否已部署：查询子图列表
- 等待同步完成：首次同步可能需要较长时间

### 端口被占用

```powershell
# 查找占用端口的进程
netstat -ano | findstr :8000
# 然后使用任务管理器结束进程，或重启 Docker
```
