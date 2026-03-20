# 本地 Graph Node 子图部署说明

Graph Node 已通过 `.\start-redis-ipfs.ps1 -GraphNode` 启动后，可按下面步骤部署五个子图（V3、V2、V4、Volume、crvUSD）。

**配置分工**：
- **部署脚本用的地址**（Graph Node / IPFS URL）：仓库根 `.env.defaults` 或 `.env.local` 中的 `GRAPH_NODE_LOCAL_URL`、`IPFS_LOCAL_URL`（或命令行 `--graph-node-url` / `--ipfs-url`）。详见各包 `deploy-local.mjs` 注释。
- **Graph Node 服务端**（链 RPC、postgres、indexer）：由 **.env 单一数据源** 生成。在 `.env.defaults` / `.env.local` 中配置：
  - `GRAPH_NODE_POSTGRES_HOST/USER/PASSWORD/DB`、`GRAPH_NODE_POSTGRES_POOL_SIZE`
  - `GRAPH_NODE_MAINNET_RPC_URL`、`GRAPH_NODE_BASE_RPC_URL`
  然后执行 **`node scripts/generate-graph-node-config.mjs`** 生成 `docker/graph-node-config.toml`，再重启：`docker compose restart graph-node`。（请勿手改 toml，改 .env 后重新生成即可。）
- **同步窗口（只保留最近 N 天）**：`scripts/subgraph-sync-blocks.json` 中的 `mainnet` / `base` 为起始区块。若希望**按时间自动只保留最近 N 天**，可用 **`yarn subgraph:update-window -- --clean-deploy`** 或带 `--days=N` 指定天数。**N 的默认值**（未写 `--days=N` 时）按优先级：环境变量 **`SUBGRAPH_SYNC_WINDOW_DAYS`** > `subgraph-sync-blocks.json` 里的 **`sync_window_days`** > 3。可放入定时任务每日或每 N 天执行。

## 低限流优先（当前套餐推荐参数）

为减少 401/403/413/429 与请求频次，当前建议使用以下组合（已在 `.env.defaults` 给出默认值）：

- `GRAPH_NODE_MAINNET_RPC_URL=QuickNode`
- `GRAPH_NODE_MAINNET_RPC_FALLBACK=Infura`
- `GRAPH_NODE_BASE_RPC_URL=Infura`
- `GRAPH_ETHEREUM_MAX_BLOCK_RANGE_SIZE=5`、`ETHEREUM_BLOCK_RANGE_SIZE=5`（在 `docker-compose.yml`）
- `SUBGRAPH_SYNC_WINDOW_DAYS=1`（默认只保留最近 1 天）

应用这套参数后，推荐执行：

```bash
yarn generate:graph-node-config
docker compose up -d --force-recreate graph-node
```

低限流部署建议按阶段执行，避免多个子图同时追历史：

```bash
yarn subgraph:deploy:low-rate
yarn subgraph:deploy:low-rate:v2
yarn subgraph:deploy:low-rate:v4
yarn subgraph:deploy:low-rate:volume
```

也可用单脚本自动编排 4 个阶段并在阶段间等待（默认 15 分钟）：

```bash
yarn subgraph:deploy:low-rate:phased
# 指定 10 分钟间隔
yarn subgraph:deploy:low-rate:phased -- --delay-minutes=10
# 指定 30 分钟间隔
yarn subgraph:deploy:low-rate:phased -- --delay-minutes=30
# 断点续跑：从第 3 阶段开始（V4）
yarn subgraph:deploy:low-rate:phased -- --from-phase=3
```

**自适应等待**：根据 graph-node 日志中的同步压力自动延长或缩短阶段间等待（需可执行 `docker logs`）：

```bash
yarn subgraph:deploy:low-rate:phased:adaptive
# 或带上限（默认 15 分钟为基准/上限）
yarn subgraph:deploy:low-rate:phased:adaptive -- --delay-minutes=25
```

脚本会采样 graph-node 最近约 800 行日志，统计 "Scanning blocks" / "Done processing trigger" 频率以及 429/413/limit 等关键词；压力大或出现限流则延长等待，压力小则缩短（最短 5 分钟，最长以 `--delay-minutes` 为上限）。容器名可通过环境变量 `GRAPH_NODE_CONTAINER_NAME` 覆盖。

定时滑窗清理可直接使用：

```bash
yarn subgraph:update-window:low-rate
```

## 一键部署（推荐）

```powershell
.\scripts\deploy-all-subgraphs-local.ps1
```

或使用 Node 脚本（跨平台，可从仓库根执行）：

```bash
yarn subgraph:deploy:local
# 部署前先清理旧 5 个子图：yarn subgraph:deploy:local -- --clean-first
```

按顺序部署：V3 → V2 → V4 → Volume → crvUSD。可选参数：`--skip-v2`、`--skip-v4`、`--skip-volume`、`--clean-first`；可指定 `--graph-node-url`、`--ipfs-url`。

**V4 需要 graph-node 支持 base 网络**：`docker-compose.yml` 中 graph-node 的 `ethereum` 已包含 `base:https://mainnet.base.org`。若刚修改过，需重启 graph-node：`docker compose restart graph-node`。

### 清理旧部署（可选，生产推荐）

若你修改了 `scripts/subgraph-sync-blocks.json` 中的区块（例如从「全量同步」改为「只同步最近 3 天」），希望删除之前已同步的旧数据、让下次部署从新区块重新开始，可先执行清理再部署。

**生产推荐：部署时自动清理**

```powershell
node scripts/deploy-all-subgraphs-local.mjs --clean-first
```

会先移除本仓库 5 个子图再部署，避免旧版本数据残留（仅删除约定名称，不动其他部署）。

**方式 A：单独执行清理脚本**

```powershell
node scripts/clean-subgraph-deployments.mjs          # 交互确认后删除
node scripts/clean-subgraph-deployments.mjs --yes   # 跳过确认（CI/脚本用）
node scripts/clean-subgraph-deployments.mjs --dry-run # 仅列出将删除的子图，不执行
```

脚本通过 Graph Node 的 8020 管理接口仅移除本仓库的 5 个子图。若节点未启动或 API 不可用，会提示使用方式 B。

**方式 B：完全重置（清空 Postgres 后重来）**

```powershell
docker compose down
docker volume rm my-uniswap-interface-main_postgres_data
docker compose up -d
# 等待 graph-node / postgres 就绪后再执行部署
.\scripts\deploy-all-subgraphs-local.ps1
```

`postgres_data` 的实际卷名可用 `docker volume ls` 查看（通常带项目名前缀）。

### 定时清理（只保留最近 N 天）

已实现脚本逻辑：`node scripts/update-subgraph-sync-window.mjs --clean-deploy` 会按当前链头重算「N 天前」区块号、应用配置、清理 5 个子图并重新部署，效果上只保留最近 N 天数据。只需把该命令放入系统定时任务即可实现定时清理。

**N 天如何设置（三种方式，优先级从高到低）**

1. **命令行**：`--days=N`，例如 `--days=7` 表示只保留最近 7 天。
2. **环境变量**：`SUBGRAPH_SYNC_WINDOW_DAYS=N`，定时任务或 .env 中设置即可，无需写 `--days=N`。
3. **配置文件**：在 `scripts/subgraph-sync-blocks.json` 中设置 **`"sync_window_days": N`**（如 `5`），不设则默认为 3。

**Linux / macOS（crontab）**

```bash
# 每天凌晨 2 点执行；N 取 subgraph-sync-blocks.json 的 sync_window_days，或设置 SUBGRAPH_SYNC_WINDOW_DAYS=7
crontab -e
# 添加一行（请把 /path/to/my-uniswap-interface-main 换成仓库根目录）：
0 2 * * * cd /path/to/my-uniswap-interface-main && node scripts/update-subgraph-sync-window.mjs --clean-deploy >> /tmp/subgraph-update-window.log 2>&1
# 或显式指定 7 天： ... --days=7 --clean-deploy ...
```

**Windows（计划任务）**

1. 打开「任务计划程序」→ 创建基本任务。
2. 触发器：每天，时间可设为凌晨 2:00。
3. 操作：启动程序。
   - 程序：`node`（或 `yarn` 的完整路径）。
   - 参数：`scripts/update-subgraph-sync-window.mjs --clean-deploy`（或 `--days=7 --clean-deploy` 指定 7 天）
   - 起始于：仓库根目录（如 `D:\my-uniswap-interface-main`）。
4. 若要用配置文件/环境变量指定 N：在「任务计划程序」中为该任务设置环境变量 `SUBGRAPH_SYNC_WINDOW_DAYS=7`，或修改 `scripts/subgraph-sync-blocks.json` 中的 `sync_window_days`。

**注意**：定时任务运行前请确保 Docker 内 graph-node / postgres / ipfs 已启动；若通过 .env 配置了 `GRAPH_NODE_LOCAL_URL`、`IPFS_LOCAL_URL`，脚本会传给子进程，无需额外设置环境变量。

---

## 1. uniswap-v3-subgraph（推荐先部署）

- **路径**: `packages/uniswap-v3-subgraph`
- **子图名**: `uniswap/uniswap-v3`
- **网络**: mainnet（docker-compose 里 graph-node 的 ethereum 为 mainnet）

```powershell
cd D:\my-uniswap-interface-main\packages\uniswap-v3-subgraph
yarn install
yarn deploy:local
```

或手动指定节点与 IPFS：

```powershell
.\deploy.ps1 -GraphNodeUrl http://localhost:8000 -IpfsUrl http://localhost:5001
```

部署后查询地址: `http://localhost:8000/subgraphs/name/uniswap/uniswap-v3`

---

## 2. uniswap-v2-subgraph

- **路径**: `packages/uniswap-v2-subgraph`
- **清单**: 需先 build 生成 `subgraph.yaml`（当前为 `v2-subgraph.yaml` / `v2-subgraph.template.yaml`）
- **网络**: mainnet

```powershell
cd D:\my-uniswap-interface-main\packages\uniswap-v2-subgraph
yarn install
yarn build
# build 会生成可部署的 subgraph，若输出为 subgraph.yaml 则：
graph codegen
graph build
graph create uniswap/uniswap-v2 --node http://localhost:8000
graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v2 subgraph.yaml
```

若 build 后清单名不是 `subgraph.yaml`，把上面最后一条命令里的 `subgraph.yaml` 换成实际生成的文件名。

---

## 3. uniswap-v4-subgraph

- **路径**: `packages/uniswap-v4-subgraph`
- **网络**: 当前 `subgraph.yaml` 为 **base**，本地 graph-node 默认只有 **mainnet**
- 若直接用 base RPC，需在 docker-compose 的 graph-node 环境里增加 `base:https://...`；否则可改 `subgraph.yaml` 的 network 为 mainnet 并改合约/startBlock（若有 mainnet 部署）。

**当前配置（base）**：

```powershell
cd D:\my-uniswap-interface-main\packages\uniswap-v4-subgraph
yarn install
yarn codegen
yarn buildonly
graph create uniswap/uniswap-v4 --node http://localhost:8000
graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v4 subgraph.yaml
```

若 graph-node 未配置 base 网络，会报错 unknown network；需在 `docker-compose.yml` 的 graph-node `environment` 里添加 base 的 RPC（如 `base:https://mainnet.base.org`）。

---

## 4. volume-subgraphs

- **路径**: `packages/volume-subgraphs`
- 内含多个子图：`subgraphs/volume`（volume/volume-mainnet）、`subgraphs/crvusd` 等。

**volume（Curve 交易量）**：

```powershell
cd D:\my-uniswap-interface-main\packages\volume-subgraphs
yarn install
cd subgraphs/volume
yarn codegen
graph build
graph create volume/volume-mainnet --node http://localhost:8000
graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 volume/volume-mainnet subgraph.yaml
```

或从仓库根目录：

```powershell
cd D:\my-uniswap-interface-main\packages\volume-subgraphs
yarn deploy:local
```

（会执行 `yarn workspace curve-volume run deploy:local`，需先在该 workspace 下 build/codegen 成功。）

**crvusd**：

```powershell
cd D:\my-uniswap-interface-main\packages\volume-subgraphs\subgraphs\crvusd
yarn codegen
graph build
graph deploy --node http://localhost:8000/ --ipfs http://localhost:5001 convex-community/crvusd
```

（包内 `deploy-local` 写的是 8020，本地节点一般是 8000，上面已改为 8000。）

---

## 前置条件

1. Graph Node + IPFS + Postgres 已启动：`.\start-redis-ipfs.ps1 -GraphNode`
2. 已安装 Graph CLI：`npm install -g @graphprotocol/graph-cli`（或项目内 yarn 已包含）
3. 各包已安装依赖：在对应包下执行 `yarn install`

## 查询地址汇总（部署成功后）

| 子图 | 按名称访问 |
|------|------------|
| V3 | http://localhost:8000/subgraphs/name/uniswap/uniswap-v3 |
| V2 | http://localhost:8000/subgraphs/name/uniswap/uniswap-v2 |
| V4 | http://localhost:8000/subgraphs/name/uniswap/uniswap-v4 |
| Volume | http://localhost:8000/subgraphs/name/volume/volume-mainnet |

用 POST + JSON body `{"query":"{ __typename }"}` 测试是否可查。

---

## 接下来如何使用（让后端/前端走本地子图）

四个子图部署成功后，需要让**后端**（以及按需让前端）使用上述本地端点，而不是 The Graph 托管地址。

### 1. 后端：在 .env 中指向本地子图

在仓库根目录的 **`.env.defaults`** 或 **`.env.local`** 中设置（后者会覆盖前者）。若后端单独读 `backend/.env`，则在那里配置亦可。

**最小配置（仅主网 / 常用链走本地）：**

```bash
# 使用本地已部署的四个子图（与上表一致）
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v3
ETHEREUM_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v3
UNISWAP_V2_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v2
UNISWAP_V4_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v4
BASE_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v4
VOLUME_MAINNET_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/volume/volume-mainnet
```

说明：

- **V3**：`UNISWAP_V3_SUBGRAPH_URL` / `ETHEREUM_SUBGRAPH_URL` 影响主网等链的 V3 池查询（报价、池列表等）。
- **V2**：`UNISWAP_V2_SUBGRAPH_URL` 影响 V2 pairs 查询（报价等）。
- **V4**：本地 V4 子图当前为 **base** 网络；`UNISWAP_V4_SUBGRAPH_URL` 与 `BASE_SUBGRAPH_URL` 设为同一本地地址后，Base 链的 V3/V4 查询会走本地。
- **Volume**：`VOLUME_MAINNET_SUBGRAPH_URL` 用于 Volume 相关统计/曲线池数据。

其他链（Polygon、Arbitrum、Optimism 等）未在上方设置时，仍使用 .env 里原有的 gateway 地址；若希望某条链也走本地，需在对应链部署相应子图并设置对应 `*_SUBGRAPH_URL`。

### 2. 报价优先走子图（可选）

若希望报价接口优先从子图拉池再回退本地数据，可设：

```bash
QUOTE_USE_SUBGRAPH_FIRST=true
```

详见 `backend/docs/QUOTE_V2_SUBGRAPH_LOCAL.md`。

### 3. 启动后端并验证

- 从仓库根或 backend 目录启动后端（会读取上述 .env）。
- 调用报价、池列表、统计等接口，或在控制台查看 `[proxy-gateway]` 等日志确认请求是否发往 `localhost:8000`。

### 4. 前端 / Web

- 前端通常通过**后端**代理或后端配置的 GraphQL 端点访问子图，因此**主要改后端 .env 即可**。
- 若前端直接请求子图 URL（如通过 `GRAPHQL_URL_OVERRIDE` 或各链 subgraph URL 配置），则需在对应环境配置中把相应 URL 改为上表中的本地地址（例如 `http://localhost:8000/subgraphs/name/uniswap/uniswap-v3` 等）。
