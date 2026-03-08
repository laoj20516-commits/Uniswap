# 子图查询指南

## ❌ 常见错误

### 错误：`{"error":"Body is required"}`

**原因**：执行命令时没有先定义 `$body` 变量

**错误示例**：

```powershell
# ❌ 错误：$body 未定义
Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body
```

**正确做法**：

```powershell
# ✅ 正确：先定义 $body
$body = @{
    query = "{ _meta { block { number } hasIndexingErrors } }"
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body
```

## ✅ 快速查询命令

### 方法 1：使用脚本（推荐）

```powershell
# 运行完整的查询脚本
.\query-subgraph.ps1

# 或运行快速查询脚本
.\quick-query-subgraph.ps1
```

### 方法 2：单行命令

#### 查询子图健康状态

```powershell
$body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'; Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" -Method POST -ContentType "application/json" -Body $body
```

#### 查询代币列表

```powershell
$body = '{"query":"query { tokens(first: 5, where: { totalValueLockedUSD_gt: \"0\" }) { id symbol name priceUSD totalValueLockedUSD } }"}'; Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" -Method POST -ContentType "application/json" -Body $body
```

#### 查询价格历史

```powershell
$body = '{"query":"query { tokenDayDatas(first: 10, orderBy: date, orderDirection: desc) { date priceUSD volume totalValueLockedUSD } }"}'; Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" -Method POST -ContentType "application/json" -Body $body
```

### 方法 3：多行命令（更易读）

```powershell
# 定义查询
$body = @{
    query = @"
{
  _meta {
    block {
      number
    }
    hasIndexingErrors
  }
}
"@
} | ConvertTo-Json

# 执行查询
$response = Invoke-RestMethod `
    -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST `
    -ContentType "application/json" `
    -Body $body

# 显示结果
$response.data._meta
```

## 📊 常用查询示例

### 1. 子图健康检查

```powershell
$body = '{"query":"{ _meta { block { number } hasIndexingErrors } }"}'
$response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST -ContentType "application/json" -Body $body

Write-Host "Block: $($response.data._meta.block.number)"
Write-Host "Has Errors: $($response.data._meta.hasIndexingErrors)"
```

### 2. 查询代币（包含 priceUSD）

```powershell
$body = '{"query":"query { tokens(first: 10, orderBy: totalValueLockedUSD, orderDirection: desc, where: { totalValueLockedUSD_gt: \"0\" }) { id symbol name decimals priceUSD totalValueLockedUSD volumeUSD } }"}'
$response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST -ContentType "application/json" -Body $body

$response.data.tokens | ForEach-Object {
    Write-Host "$($_.symbol) - Price: $$($_.priceUSD) - TVL: $$($_.totalValueLockedUSD)"
}
```

### 3. 搜索代币

```powershell
$searchTerm = "USDC"
$body = @{
    query = "query { tokens(where: { symbol_contains_nocase: `"$searchTerm`" }) { id symbol name decimals priceUSD } }"
} | ConvertTo-Json

$response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST -ContentType "application/json" -Body $body

$response.data.tokens
```

### 4. 查询池子信息

```powershell
$body = '{"query":"query { pools(first: 5, orderBy: totalValueLockedUSD, orderDirection: desc) { id token0 { symbol } token1 { symbol } totalValueLockedUSD volumeUSD } }"}'
$response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST -ContentType "application/json" -Body $body

$response.data.pools | ForEach-Object {
    Write-Host "$($_.token0.symbol)/$($_.token1.symbol) - TVL: $$($_.totalValueLockedUSD)"
}
```

### 5. 查询特定代币的价格历史

```powershell
$tokenAddress = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"  # USDC
$startDate = [math]::Floor([DateTimeOffset]::Now.AddDays(-7).ToUnixTimeSeconds())
$endDate = [math]::Floor([DateTimeOffset]::Now.ToUnixTimeSeconds())

$body = @{
    query = "query { tokenDayDatas(where: { token: `"$tokenAddress`", date_gte: $startDate, date_lte: $endDate }, orderBy: date, orderDirection: asc) { date priceUSD volume totalValueLockedUSD } }"
} | ConvertTo-Json

$response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST -ContentType "application/json" -Body $body

$response.data.tokenDayDatas | ForEach-Object {
    $date = [DateTimeOffset]::FromUnixTimeSeconds([int]$_.date).DateTime
    Write-Host "$date - Price: $$($_.priceUSD) - Volume: $$($_.volume)"
}
```

## 🔍 调试技巧

### 1. 检查子图是否可用

```powershell
try {
    $response = Invoke-WebRequest -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" -Method GET
    Write-Host "Subgraph is accessible" -ForegroundColor Green
} catch {
    Write-Host "Subgraph is not accessible: $($_.Exception.Message)" -ForegroundColor Red
}
```

### 2. 验证 JSON 格式

```powershell
# 检查 $body 是否正确格式化
$body = @{ query = "{ _meta { block { number } } }" } | ConvertTo-Json
Write-Host $body
# 应该输出: {"query":"{ _meta { block { number } } }"}
```

### 3. 查看完整响应

```powershell
$body = '{"query":"{ _meta { block { number } } }"}'
$response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
    -Method POST -ContentType "application/json" -Body $body

# 查看完整响应对象
$response | ConvertTo-Json -Depth 10

# 或查看错误信息
if ($response.errors) {
    $response.errors | ConvertTo-Json
}
```

## ⚠️ 常见问题

### Q1: 为什么返回的 block.number 是空的？

**A**: 子图可能还在初始化或索引中。等待几分钟后再次查询。

### Q2: 如何检查子图是否在索引？

```powershell
# 检查 Graph-Node 日志
docker logs --tail 20 my-uniswap-interface-main-graph-node-1 | Select-String "Syncing|Started"
```

### Q3: 如何查看查询错误详情？

```powershell
$body = '{"query":"{ _meta { block { number } } }"}'
try {
    $response = Invoke-RestMethod -Uri "http://localhost:8000/subgraphs/name/uniswap/uniswap-v3" `
        -Method POST -ContentType "application/json" -Body $body -ErrorAction Stop
    
    if ($response.errors) {
        $response.errors | ForEach-Object {
            Write-Host "Error: $($_.message)" -ForegroundColor Red
            Write-Host "Path: $($_.path -join ', ')" -ForegroundColor Yellow
        }
    }
} catch {
    Write-Host "Request failed: $($_.Exception.Message)" -ForegroundColor Red
}
```

## 📝 最佳实践

1. **始终先定义变量**：在使用 `$body` 之前先定义它
2. **使用脚本**：对于常用查询，使用脚本更可靠
3. **错误处理**：使用 `try-catch` 处理可能的错误
4. **验证数据**：检查响应中是否包含预期数据
5. **格式化输出**：使用 `ConvertTo-Json` 格式化复杂对象

## 🔗 相关文件

- `query-subgraph.ps1` - 完整的子图查询脚本
- `quick-query-subgraph.ps1` - 快速查询脚本
- `monitor-indexing-speed.ps1` - 索引速度监控脚本
