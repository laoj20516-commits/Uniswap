# 快速启动指南 - 减少索引时间

## 问题

从区块 12369621 开始索引需要处理超过 1100 万个区块，可能需要数天到数周时间。

## 解决方案

### 方案 1：使用较新的起始区块（推荐，已配置）

已修改 `subgraph.yaml` 和 `v3-subgraph.yaml`，将起始区块从 `12369621` 改为 `24140000`。

**优点：**

- 只需要索引约 50000 个区块（约 1 周的数据）
- 索引时间从数周减少到数小时
- 配置简单，无需额外步骤

**缺点：**

- 历史数据（区块 12369621 到 24140000 之间）不会被索引
- 如果需要完整历史数据，仍需要从头索引

### 方案 2：使用 Grafting（需要额外配置）

如果您需要完整的历史数据，可以使用 grafting 从官方子图嫁接。

**步骤：**

1. 参考 `GRAFTING_SETUP.md` 配置 grafting
2. 需要先将官方子图部署到本地 Graph Node
3. 获取官方子图的 IPFS hash
4. 配置 graft 参数

### 方案 3：使用官方子图（最简单）

直接使用官方 Uniswap 子图，无需本地索引：

修改 `server/.env`：

```env
UNISWAP_V3_SUBGRAPH_URL=https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3
```

## 当前配置

已应用**方案 1**，起始区块设置为 `24140000`。

## 重新部署

修改配置后，需要重新部署子图：

```bash
# 进入子图目录
cd packages/uniswap-v3-subgraph

# 重新构建
yarn codegen
graph build

# 重新部署（如果使用 docker-compose）
docker-compose restart subgraph-deployer

# 或者手动部署
graph deploy \
  --node http://localhost:8000 \
  --ipfs http://localhost:5001 \
  uniswap/uniswap-v3
```

## 验证

部署后，检查子图是否开始索引：

```bash
# 查看日志
docker logs -f my-uniswap-interface-main-subgraph-deployer-1

# 查询子图状态
curl -X POST http://localhost:8000/subgraphs/name/uniswap/uniswap-v3 \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'
```

## 调整起始区块

如果需要调整起始区块号，修改 `subgraph.yaml` 中的 `startBlock` 值：

- **更早的区块**：更多历史数据，但索引时间更长
- **更新的区块**：更少历史数据，但索引时间更短

建议范围：当前区块减去 10000 到 100000。
