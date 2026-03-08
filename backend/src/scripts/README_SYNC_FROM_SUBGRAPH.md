# 从子图同步数据到 unifiedDataSource.json（优化版）

## 概述

`syncFromSubgraphToUnified.ts` 脚本用于从子图（The Graph）自动同步 Token 和 Pool 数据到 `unifiedDataSource.json` 文件。

## 功能特性

### 核心功能

- ✅ 从子图查询 Token 数据（包括基础信息和市场数据）
- ✅ 从子图查询 Pool 数据（V3）
- ✅ 自动获取 Token 市场数据（价格、TVL）
- ✅ 自动获取 Token 项目数据（logo、描述等）
- ✅ 转换为 `LocalTokenDataSource` 和 `LocalPoolDataSource` 格式
- ✅ 支持合并模式（保留现有数据）
- ✅ 支持批量处理（提高效率）

### 优化特性（新增）

- ✅ **并发控制**：限制同时获取市场数据的数量，避免过载
- ✅ **进度条显示**：实时显示同步进度、ETA、当前处理项
- ✅ **断点续传**：支持从上次中断处继续，避免重复查询
- ✅ **中间结果保存**：定期保存检查点，每 50 个 Token 保存一次
- ✅ **错误恢复**：记录失败项到文件，支持后续重试

## 使用方法

### 基本用法

```bash
# 使用默认配置（ETHEREUM 链，1000 个 Token，500 个 Pool）
ts-node server/src/scripts/syncFromSubgraphToUnified.ts
```

### 指定链

```bash
# 同步 Arbitrum 链的数据
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --chain ARBITRUM
```

### 指定数量限制

```bash
# 同步 500 个 Token 和 200 个 Pool
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --token-limit 500 --pool-limit 200
```

### 合并模式

```bash
# 合并到现有数据（不覆盖）
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --merge
```

### 并发控制

```bash
# 限制并发数为 5（同时获取市场数据的数量）
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --concurrency 5
```

### 断点续传

```bash
# 从上次中断处继续同步
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --resume
```

### 清除检查点

```bash
# 清除检查点，从头开始同步
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --clear-checkpoint
```

### 完整示例

```bash
# 同步 Polygon 链的 2000 个 Token 和 1000 个 Pool，并发数 10，并合并到现有数据
ts-node server/src/scripts/syncFromSubgraphToUnified.ts \
  --chain POLYGON \
  --token-limit 2000 \
  --pool-limit 1000 \
  --concurrency 10 \
  --merge

# 从上次中断处继续同步
ts-node server/src/scripts/syncFromSubgraphToUnified.ts --resume
```

## 命令行参数

| 参数 | 说明 | 默认值 | 示例 |
| `--chain` | 要同步的链 | `ETHEREUM` | `--chain ARBITRUM` |
| `--token-limit` | Token 数量限制 | `1000` | `--token-limit 500` |
| `--pool-limit` | Pool 数量限制 | `500` | `--pool-limit 200` |
| `--concurrency` | 并发数（同时获取市场数据的数量） | `10` | `--concurrency 5` |
| `--merge` | 合并到现有数据 | `false` | `--merge` |
| `--resume` | 从检查点恢复（断点续传） | `false` | `--resume` |
| `--clear-checkpoint` | 清除检查点，从头开始 | `false` | `--clear-checkpoint` |

## 支持的链

- `ETHEREUM` - 以太坊主网
- `POLYGON` - Polygon
- `ARBITRUM` - Arbitrum One
- `OPTIMISM` - Optimism
- `BASE` - Base
- `AVALANCHE` - Avalanche
- `CELO` - Celo
- `BNB` - BNB Chain
- `BLAST` - Blast
- 其他支持的链...

## 输出文件

同步后的数据保存在：

server/src/web/unifiedDataSource.json

文件结构：

```json
{
  "metadata": {
    "version": "1.0.0",
    "generatedAt": "2024-01-01T00:00:00.000Z",
    "description": "从子图自动同步的数据 (链: ETHEREUM)",
    "source": "subgraph",
    "chain": "ETHEREUM"
  },
  "tokens": [...],
  "pools": [...],
  "portfolios": [...],
  "historical": {...}
}
```

## 数据来源

### Token 数据来源

1. **基础信息**：从子图查询（symbol, name, decimals, totalSupply 等）
2. **市场数据**：通过 `getTokenMarketData` 服务获取（价格、TVL）
3. **项目数据**：通过 `getTokenProjectData` 服务获取（logo、描述等）

### Pool 数据来源

- 从子图直接查询 V3 Pool 数据
- 包括 token0/token1、TVL、交易量等信息

## 检查点和断点续传

### 检查点文件位置

检查点文件保存在：

server/src/web/.sync-checkpoints/
├── checkpoint.json      # 同步进度检查点
└── failed-items.json   # 失败项记录

### 检查点内容

检查点包含以下信息：

- 已处理的 Token/Pool 数量
- 当前 skip 位置
- 已处理的 ID 列表（避免重复）
- 开始时间和最后更新时间

### 使用断点续传

1. **自动保存**：脚本每处理 50 个 Token 自动保存检查点
2. **手动恢复**：使用 `--resume` 参数从检查点恢复
3. **清除检查点**：同步成功后自动清除，或使用 `--clear-checkpoint` 手动清除

### 失败项重试

失败的 Token/Pool 会保存到 `failed-items.json`，包含：

- 失败类型（token/pool）
- 错误信息
- 重试次数
- 时间戳

可以手动查看失败项，决定是否重试。

## 注意事项

1. **子图可用性**：确保子图服务正常运行（Graph Node 或 The Graph 官方服务）
2. **API 限制**：大量数据同步可能需要较长时间，建议分批处理
3. **数据覆盖**：默认模式会覆盖现有数据，使用 `--merge` 可以合并
4. **网络连接**：需要能够访问子图服务（本地或远程）
5. **并发控制**：默认并发数为 10，可根据网络情况调整（`--concurrency`）
6. **检查点目录**：`.sync-checkpoints` 目录会在首次运行时自动创建

## 定时同步

可以设置定时任务自动同步：

### 使用 cron（Linux/Mac）

```bash
# 每天凌晨 2 点同步
0 2 * * * cd /path/to/project && ts-node server/src/scripts/syncFromSubgraphToUnified.ts
```

### 使用 Windows 任务计划程序

1. 打开任务计划程序
2. 创建基本任务
3. 设置触发器（每天）
4. 操作：启动程序
   - 程序：`ts-node`
   - 参数：`server/src/scripts/syncFromSubgraphToUnified.ts`

## 故障排除

### 错误：无法连接到子图

**原因**：子图服务未运行或网络问题

**解决**：

1. 检查 Graph Node 是否运行：`docker ps | grep graph-node`
2. 检查子图 URL 配置：`server/src/config/graphql.ts`
3. 测试子图连接：`curl http://localhost:8000/subgraphs/name/uniswap/uniswap-v3`

### 错误：Token 数据不完整

**原因**：某些 Token 可能没有市场数据或项目数据

**解决**：这是正常情况，脚本会跳过无法获取的数据

### 错误：文件写入失败

**原因**：权限问题或磁盘空间不足

**解决**：

1. 检查文件权限
2. 检查磁盘空间：`df -h`
3. 确保 `server/src/web` 目录存在

## 性能优化

1. **批量处理**：脚本自动使用批量处理（每批 100 个）
2. **并发控制**：限制同时获取市场数据的数量（默认 10，可配置）
3. **进度条**：使用 `cli-progress` 显示实时进度（如果已安装）
4. **断点续传**：避免重复查询已处理的数据
5. **检查点保存**：每 50 个 Token 保存一次，减少数据丢失风险
6. **缓存**：使用现有的缓存机制（如果启用）

## 并发控制说明

并发控制限制同时获取市场数据的数量，避免：

- 对子图服务造成过大压力
- 网络请求过多导致超时
- 内存占用过高

**建议配置**：

- 本地子图：`--concurrency 20-30`
- 远程子图（The Graph）：`--concurrency 5-10`
- 网络较慢：`--concurrency 3-5`

## 相关文件

- `server/src/types/dataSource.types.ts` - 数据源类型定义
- `server/src/graphql/services/tokenMarketService.ts` - Token 市场数据服务
- `server/src/graphql/services/tokenProjectService.ts` - Token 项目数据服务
- `server/src/scripts/consolidateDataSource.ts` - 数据源整合脚本
