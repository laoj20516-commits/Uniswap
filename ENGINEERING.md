# Engineering Guide

## 工程体系概览

本项目实现了完整的现代化 TypeScript/Monorepo/Web3 工程体系：

docker compose up -d --force-recreate graph-node

docker compose logs -f graph-node

### 🛡️ 类型安全全链路

- **Tamagui**: 自动生成 `.tamagui/generated` 类型声明
- **SDK 包**: 统一的 `tsconfig.json` 配置，支持 CJS/ESM/类型声明
- **i18n**: 模板字符串调用，类型安全
- **Monorepo**: workspace 依赖自动类型流转

### ⚡ 构建自动化

- **tsup**: 统一构建工具，支持 CJS/ESM/类型声明
- **Turbo**: 智能缓存和并行构建
- **Monorepo**: workspace 依赖自动管理

### 🔄 CI/CD 友好

- **自动类型生成**: prebuild 阶段自动执行 `yarn tamagui`
- **自动校验**: CI 自动运行 typecheck、lint、test
- **自动发布**: 支持 semantic-release 自动发布

### 👥 协作规范

- **Husky**: Git hooks 自动执行 lint-staged
- **ESLint**: 统一的代码规范检查
- **Prettier**: 统一的代码格式化
- **TypeScript**: 严格的类型检查

## 快速开始

### 开发环境

```bash
# 安装依赖
yarn install

# 开发模式
yarn dev

# 类型检查
yarn typecheck

# 代码检查
yarn lint

# 格式化
yarn format:fix
```

### 构建

```bash
# 构建所有包
yarn build

# 构建特定包
yarn workspace ui build
```

### 测试

```bash
# 运行所有测试
yarn test

# 运行特定包测试
yarn workspace ui test
```

## 包结构

```
packages/
├── ui/                 # UI 组件库
├── permit2-sdk/        # SDK 包
├── utilities/          # 工具函数
└── ...

apps/
├── web/               # Web 应用
├── mobile/            # 移动应用
└── extension/         # 浏览器扩展
```

## 技术栈

- **构建工具**: tsup, turbo
- **类型系统**: TypeScript
- **UI 框架**: Tamagui
- **包管理**: Yarn Workspaces
- **代码规范**: ESLint, Prettier
- **Git Hooks**: Husky
- **CI/CD**: GitHub Actions

## 最佳实践

1. **类型安全**: 所有代码必须有类型声明
2. **构建一致性**: 使用统一的构建配置
3. **代码规范**: 提交前自动格式化
4. **测试覆盖**: 重要功能必须有测试
5. **文档完整**: 关键功能必须有文档

---

## 生产环境：Graph Node 与子图

本地或自建 Graph Node 用于子图索引时，建议按以下规范操作，保证行为可控、可重复、易排错。

### RPC 与区块范围

- **主网 / Base**：在 `.env.defaults` 中配置 `GRAPH_NODE_MAINNET_RPC_URL`、`GRAPH_NODE_MAINNET_RPC_FALLBACK`、`GRAPH_NODE_BASE_RPC_URL`。推荐主网使用 QuickNode 主用、Chainstack 备用，Base 使用 Infura 等带 key 的 RPC，避免 403/429。
- **区块范围**：`docker-compose.yml` 中 `GRAPH_ETHEREUM_MAX_BLOCK_RANGE_SIZE` 与 `ETHEREUM_BLOCK_RANGE_SIZE` 控制单次 `eth_getLogs` 请求块数。遇 RPC「Block range limit」或 **413 Payload Too Large** 时，可调小（如 `5`）；稳定后可适当调大以加速同步。
- 修改 RPC 或区块范围后：执行 `node scripts/generate-graph-node-config.mjs`（若改的是主网/Base URL），然后 `docker compose up -d --force-recreate graph-node`。

### 子图部署与清理策略

- **仅移除本仓库约定的 5 个子图**：`scripts/clean-subgraph-deployments.mjs` 只删除 `uniswap/uniswap-v3`、`uniswap/uniswap-v2`、`uniswap/uniswap-v4`、`volume/volume-mainnet`、`volume/crvusd-mainnet`，不会动其他部署，符合生产安全。
- **“只保留最近 N 天”的自动清理**：Graph Node 不支持按区块删除旧数据，通过**滑动窗口 + 清理重部署**实现：
  - 使用 **`scripts/update-subgraph-sync-window.mjs`** 按当前链头计算“N 天前”的区块号，写回 `subgraph-sync-blocks.json`，再清理旧部署并重新部署，索引从新区块开始，效果上只保留最近 N 天。
  - 推荐定时任务（如 cron/计划任务每日或每 3 天执行）：  
    `node scripts/update-subgraph-sync-window.mjs --days=3 --clean-deploy`  
    会：更新 JSON → 应用至各子图配置 → 清理 5 个子图 → 重新部署（仅同步最近 3 天）。`--clean-deploy` 已包含应用配置，可不写 `--apply`。  
    **cron / Windows 计划任务示例**见 `scripts/DEPLOY-SUBGRAPHS-LOCAL.md` 中「定时清理（只保留最近 N 天）」小节。
  - 仅更新区块号不部署：  
    `node scripts/update-subgraph-sync-window.mjs --days=3` 或 `--days=3 --apply`  
  - 预览将写入的区块号：  
    `node scripts/update-subgraph-sync-window.mjs --days=3 --dry-run`  
  - RPC 请求带 15s 超时；若通过 .env 配置了 `GRAPH_NODE_LOCAL_URL` / `IPFS_LOCAL_URL`，会传给 clean/deploy 子进程，便于定时任务使用。
- **推荐流程（一次性重部署）**：
  - 日常重部署（如改了 startBlock 或子图代码）：  
    `node scripts/deploy-all-subgraphs-local.mjs --clean-first`  
    会先清理上述 5 个子图再部署，避免旧版本数据残留。
  - 仅查看将要清理的子图（不执行删除）：  
    `node scripts/clean-subgraph-deployments.mjs --dry-run`
  - 手动清理后需确认再删：  
    `node scripts/clean-subgraph-deployments.mjs`（交互式）  
  - CI/脚本中跳过确认：  
    `node scripts/clean-subgraph-deployments.mjs --yes`
- **完全重置**（清空所有子图与 DB）：  
  `docker compose down` → 删除 `postgres_data` 卷 → `docker compose up -d` → 再执行部署脚本。

### 监控与日志

- 查看 graph-node 是否在同步、是否有 413/403/429：  
  `docker compose logs -f graph-node`
- 同步会持续数小时属正常；持续出现 RPC 错误时可调整 RPC 或区块范围（见上）。

### 低限流优先（当前 RPC 套餐建议）

- **RPC 组合**：mainnet 用 `GRAPH_NODE_MAINNET_RPC_URL=QuickNode`，`GRAPH_NODE_MAINNET_RPC_FALLBACK=Infura`；base 用 `GRAPH_NODE_BASE_RPC_URL=Infura`。  
- **区块范围**：保持 `GRAPH_ETHEREUM_MAX_BLOCK_RANGE_SIZE=5`、`ETHEREUM_BLOCK_RANGE_SIZE=5`，优先稳定避免 413 / block-range 拒绝。  
- **滑动窗口默认**：`SUBGRAPH_SYNC_WINDOW_DAYS=1`（并在 `scripts/subgraph-sync-blocks.json` 中保留 `sync_window_days=1`）。  
- **低限流部署顺序**：先核心再扩展，避免 5 个子图同时追历史：
  1) `yarn subgraph:deploy:low-rate`（仅 V3）  
  2) `yarn subgraph:deploy:low-rate:v2`  
  3) `yarn subgraph:deploy:low-rate:v4`  
  4) `yarn subgraph:deploy:low-rate:volume`  
- **单命令编排（带等待）**：`yarn subgraph:deploy:low-rate:phased`（默认阶段间等待 15 分钟）；可用 `-- --delay-minutes=10|30` 调整，`-- --from-phase=3` 断点续跑。
- **自适应等待**：`yarn subgraph:deploy:low-rate:phased:adaptive`（根据 graph-node 日志同步压力自动延长/缩短等待，5–上限分钟）；可设 `GRAPH_NODE_CONTAINER_NAME` 指定容器名。  
- **定时滑窗清理**：`yarn subgraph:update-window:low-rate`（默认按 1 天窗口更新 + 清理 + 重部署）。

### 磁盘与卷

- Docker 不会自动清理未使用的镜像/卷。需要时可用 `docker system prune -f`；**不要**对 `postgres_data` 或 IPFS 相关卷执行 `prune --volumes`，除非确需清空索引数据。

### 脚本速查

| 能力 | 命令（可加 `yarn` 前缀） |
| ------ | -------------------------- |
| 生成 graph-node 配置 | `yarn generate:graph-node-config` 或 `node scripts/generate-graph-node-config.mjs` |
| 应用同步区块配置 | `yarn subgraph:apply-sync-blocks`；仅预览不写盘：`yarn subgraph:apply-sync-blocks -- --dry-run` |
| 清理 5 个子图（交互） | `yarn subgraph:clean`；无确认：`yarn subgraph:clean -- --yes`；仅预览：`-- --dry-run` |
| 本地全量部署 | `yarn subgraph:deploy:local`；部署前清理：`yarn subgraph:deploy:local -- --clean-first` |
| 低限流分阶段部署 | `yarn subgraph:deploy:low-rate`（V3）→ `:v2` → `:v4` → `:volume` |
| 低限流自动编排（带间隔） | `yarn subgraph:deploy:low-rate:phased`（默认 15 分钟；可传 `-- --delay-minutes=10 | 30`） |
| 低限流自适应等待 | `yarn subgraph:deploy:low-rate:phased:adaptive`（按 graph-node 日志压力调整等待） |
| 滑动窗口（只保留 N 天） | `yarn subgraph:update-window -- --days=3` 或省略 `--days`（用 `sync_window_days`/`SUBGRAPH_SYNC_WINDOW_DAYS`）；更新+清理+重部署：`-- --clean-deploy` |
