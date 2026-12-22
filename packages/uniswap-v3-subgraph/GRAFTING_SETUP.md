# 只同步近期数据：startBlock 与 Grafting

本仓库支持两种方式“只存/只同步近期数据”，减少存储与同步量。

---

## 方式一：仅用 startBlock（当前默认，无需 grafting）

**已配置**：`subgraph.yaml` / `v3-subgraph.yaml` 中 Factory 的 `startBlock: 21400000`。

- **含义**：只从以太坊主网区块 21,400,000 开始索引，不索引更早的历史。
- **效果**：只需同步约 10 万区块（约最近一两周），存储与 RPC 请求量最小化。
- **适用**：满足报价、Limit 页价格、近期池子与交易等“现有需要”即可时使用。

**调整建议**：

- 需要更多历史（例如一个月）：可改为 `startBlock: 21000000`；一年左右可用 `18000000` 或 `12369621`（V3 部署块）。
- 只要最近几天：可改为 `startBlock: 21500000` 或更高（数值越大，同步越少）。

修改后重新构建并部署：

```bash
yarn codegen
yarn graph build
# 再执行 deploy.ps1 或 deploy-all-subgraphs-local.ps1
```

---

## 方式二：Grafting（在已有“基础部署”时使用）

Grafting 从**本地 Graph Node 上已有**的同一子图部署复制状态到某一区块，再从该区块继续索引，适合在已有一次完整/长期同步后做“新版本快速上线”或减少二次同步量。

**前提**：本地 Graph Node 里已经有一个已同步的 Uniswap V3 子图部署（例如之前用 startBlock 或全量同步过的 `uniswap/uniswap-v3`），并知道其 **IPFS 部署 Hash**。

**步骤概览**：

1. **获取基础部署的 IPFS Hash**

   部署一次当前子图后，从 deploy 输出或 Admin API 获取 Build completed 的 `Qm...`，或：

   ```bash
   curl -s -X POST http://localhost:8020 -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","method":"subgraph_deployments","id":1}' | jq -r '.result[] | select(.name=="uniswap/uniswap-v3") | .ipfs_hash'
   ```

2. **在 manifest 中启用 graft**

   在 `subgraph.yaml` 或 `v3-subgraph.yaml` 中取消注释并填写：

   ```yaml
   graft:
     base: QmXXX   # 上一步得到的 IPFS hash
     block: 21400000   # 嫁接区块（必须 ≤ 基础部署已同步到的区块）
   ```

3. **重新构建并部署**

   ```bash
   yarn codegen
   yarn graph build
   # 再执行 deploy.ps1
   ```

**注意**：Grafting 的 `base` 必须是**同一台 Graph Node** 上已存在的部署；不能直接填 Gateway 上的远程子图 ID。若没有这样的基础部署，用**方式一（仅 startBlock）**即可满足“只同步近期数据”。

---

## 验证是否只同步近期

- 部署后查看日志是否从预期区块开始扫块（例如 21,000,000 附近）。
- 查询子图 `_meta { block { number } }`，确认当前同步高度 ≥ startBlock（或 graft block）。

```bash
docker logs -f <graph-node-container> 2>&1 | findstr /i "Scanning blocks"
```

---

## 小结

| 方式        | 是否需要“基础部署” | 当前是否已用 |
|-------------|--------------------|--------------|
| startBlock  | 否                 | 是（21400000，约最近一两周） |
| Grafting    | 是（本地已有部署） | 否（可选）   |

只满足现有需要时，**保持当前 startBlock 即可**；若日后在本地跑出过完整/长期同步，再按需启用 Grafting。
