# 链上相关测试：分层 + 按需 fixture

目标：**mock / Anvil fork / HTTP 录制与手写 JSON** 分工明确，按模块扩展，而不是维护单一「全链数据中心」。

## L1 — 单元（默认 `yarn test`）

- `setupTests.core.ts`：`createEthersProvider` → `null`，`hooks/useEthersProvider` → 无 provider（除非 `RUN_ROUTING_INTEGRATION=1`）。
- 组件/钩子：对**本模块边界** `jest.mock`（如 `Web3Provider/index.test.tsx` 自管 ethers）。
- **不要**在默认单测里依赖公网 JSON-RPC。

详见：`src/test-utils/jestChainEnvironment.ts`、`src/test-utils/chainTestLayers.ts`。

## L2 — 真实 EVM 语义（Anvil 分叉 + 固定区块）

需要 **主网/Base 等真实状态机** 时，用 Foundry **Anvil** 分叉，并 **pin 区块** 以保证可重复：

1. 安装 Foundry，配置分叉上游 RPC（`ANVIL_FORK_URL` / `ETH_RPC_URL` 等，见 `scripts/run-anvil-fork.mjs` 注释）。
2. 固定区块（任选其一）：
   - 环境变量 **`ANVIL_FORK_BLOCK_NUMBER`**（十进制字符串），再 `yarn anvil:mainnet` / `yarn anvil:base`；或
   - **`yarn anvil:mainnet:pinned` / `yarn anvil:base:pinned`**：从 `pinned-blocks.local.json`（若存在）否则 **`pinned-blocks.json`**（仓库默认可提交）否则 `pinned-blocks.example.json`（模板回退）读取对应链的 `forkBlockNumber`（等价于 `node scripts/run-anvil-fork.mjs mainnet --pinned`）。
   - 自定义 JSON 路径：`--pinned-json=相对或绝对路径`（可单独使用，不必再写 `--pinned`）。未指定路径时：环境变量 **`ANVIL_PINNED_BLOCKS_JSON`**（可选）→ 否则优先 `pinned-blocks.local.json` → **`pinned-blocks.json`** → `pinned-blocks.example.json`。
3. **前端 / 浏览器真实打到本机 Anvil**（否则 wagmi 仍走 `chainInfo` 里 Infura 等，Anvil 终端看不到页面发起的 JSON-RPC）：
   - **一键（推荐）**：`yarn workspace @uniswap/interface dev:anvil-stack` 同开 pinned Anvil + rpc-stub（:4001）并为 CRA 注入 **`REACT_APP_DEV_RPC_STUB_URL`**；**GraphQL / Trading 等仍走完整后端 :4000**，需另起 `yarn workspace backend dev`。仅栈脚本：`yarn anvil:stack:rpc` / `anvil:stack:rpc:base`。若使用 **`ANVIL_PORT` 非默认端口**，请改用手动分终端启动，并为 `rpc-stub` / 前端配置对应 `REACT_APP_LOCAL_ANVIL_RPC_<chainId>`。
   - **端口占用**：`run-anvil-fork.mjs` 启动前会检测 bind；若被占用会提示设置 **`ANVIL_PORT`** 或结束旧进程（脚本会为 mainnet/base 显式传入 `--port`）。一键结束默认 **8545 / 8546 / 4000 / 4001** 监听：`yarn anvil:free-ports`（或 `node apps/web/scripts/freeAnvilPorts.mjs`，支持 `--dry-run`、`--ports=8545,4000`）。
   - 或分终端：A `yarn anvil:mainnet:pinned`（或 `anvil:base:pinned`）
   - **默认 `REACT_APP_RPC_USE_BACKEND_PROXY=true`（走后端 `/api/rpc`）**：日常 **`yarn workspace backend dev` + `yarn web start`** 即可（`/api/rpc` → :4000）。要 **stub 分端口** 时再：`yarn dev:rpc-stub:anvil`，并在 **`apps/web/.env.local`** 设 `REACT_APP_DEV_RPC_STUB_URL=http://127.0.0.1:4001` 后重启 web。stub 与完整后端同源 `getOrderedRpcUrls`；**不必**在前端设 `REACT_APP_LOCAL_ANVIL_FORK`（该变量给 **rpc-stub 进程**，见 `dev:rpc-stub:anvil`）。
   - **直连浏览器 → Anvil**（`REACT_APP_RPC_USE_BACKEND_PROXY=false`）：终端 B `yarn start:local-anvil`（设 `REACT_APP_LOCAL_ANVIL_FORK=true`；主网 `8545`、Base `8546`，与 `rpcConfig` 同名变量；`.env.defaults` 里该项默认为 `false`）
4. 跑需要真实栈的 Jest 时设 **`RUN_ROUTING_INTEGRATION=1`**（例如 `yarn test:routing:integration`）；单测默认仍禁链上 XHR。

## L3 — 稳定、离线、少量数据

- **应用 HTTP / 后端 API**：与现有 **`jestLocalhostApiNocks`** 一致；单 suite 专用 URL 在测试文件内 `nock(...).reply(...)`，可 `.persist()`。
- **手写 JSON**：放在 **`modules/`** 下按业务域分子目录，保持小体量、可 code review。
- **JSON-RPC 大量录制**：维护成本高；优先 **L2 Anvil**；若必须离线回放，再对**极少数** method 做 fixture，并注明区块与合约地址。

## 目录约定

| 路径 | 用途 |
|------|------|
| `pinned-blocks.json` | 仓库默认 pinned 分叉高度（可提交、可 code review） |
| `pinned-blocks.example.json` | 模板；仅当未提供 `pinned-blocks.json` 时作为回退 |
| `modules/` | 按模块追加 fixture，见 `modules/README.md` |

## 相关脚本与配置

- `package.json`：`anvil:mainnet` / `anvil:mainnet:pinned`、`anvil:base` / `anvil:base:pinned`、`start:local-anvil`
- `jest.config.routing-integration.cjs`：集成 Jest 子集 + `RUN_ROUTING_INTEGRATION`
- `packages/smart-order-router`：包内 TypeChain factory 的 jest mock（与 web 默认桩不同层）
