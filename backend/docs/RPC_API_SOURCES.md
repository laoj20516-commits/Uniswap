# RPC API 获取与配置（尽量不限量）

需要用到链上功能（Swap/Send/Approval、查回执等）时，必须配置 RPC。下面先给出**生产环境推荐**，再按「尽量少限制」列出各选项。

---

## 0. 生产环境推荐（最符合生产实际）

生产环境需要：**高可用、可预期用量与成本、多链覆盖、少运维、有 SLA 或支持**。实际常见做法如下。

| 场景 | 推荐做法 | 说明 |
|------|----------|------|
| **多数团队（首选）** | **托管 RPC 付费档** | [Alchemy](https://www.alchemy.com/) Growth/Scale、[QuickNode](https://www.quicknode.com/)、[Chainstack](https://chainstack.com/) 等。多链统一配置、按用量/包月可预期、SLA、无需自己跑节点。本项目：主网填 `MAINNET_RPC_URL` / `RPC_URL_1`，其他链填 `RPC_URL_137`、`RPC_URL_8453` 等；或只用 QuickNode 的 `QUICKNODE_*` 自动多链。 |
| **要控成本且主网优先** | **主网自建 + 其余托管** | 主网用自建 Geth/Erigon（见 [SELF_HOSTED_NODE.md](./SELF_HOSTED_NODE.md)），`MAINNET_RPC_URL` 指本机；Base/Arbitrum 等用 Alchemy/QuickNode 等一条链一个 URL。 |
| **强合规 / 零第三方** | **全链自建或自建+托管混合** | 每条链自建节点，或 Chainstack/GetBlock 等「专用节点」托管（按节点计费，无按请求条数限制）。 |

**生产配置要点**

- 不要依赖代码里的 **FALLBACK 公共 RPC** 作为主源（易限速、不稳定），至少为常用链配置专属 `RPC_URL_{chainId}` 或 QuickNode。
- 重要链建议**主 + 备**：同一 chainId 配两个来源（如两个 Alchemy App、或 Alchemy + 自建），在 `rpcConfig` 或应用层做故障切换（若当前项目未实现，可先单源，后续加 fallback 逻辑）。
- 用量大时优先选 **按 compute units / 请求包月** 的套餐，避免突发被限流。

---

## 1. 无第三方限制：自建节点（推荐长期/生产）

自己跑全节点，RPC 只受自己机器和带宽限制。

- **Ethereum**： [Geth](https://geth.ethereum.org/) 或 [Erigon](https://github.com/ledgerwatch/erigon)  
  - 同步后把 RPC 指向本机，例如：`http://127.0.0.1:8545`
- **多链**：每条链各自跑节点，或使用 [Chainstack](https://chainstack.com/)、[GetBlock](https://getblock.io/) 等自建节点托管（按节点计费，一般无按请求条数限制）。

**本仓库自建节点步骤（Docker，含 Windows）**：见 [SELF_HOSTED_NODE.md](./SELF_HOSTED_NODE.md)。

**在本项目中的配置**（.env 或 .env.defaults）：

```bash
# 主网指向自建节点
MAINNET_RPC_URL=http://127.0.0.1:8545
RPC_URL_1=http://127.0.0.1:8545

# 其他链若也自建，按 chainId 配置
# RPC_URL_137=http://...
# RPC_URL_8453=http://...
```

---

## 2. 高限额免费 / 免费档（无需自建）

| 来源 | 说明 | 获取方式 | 本项目配置方式 |
|------|------|----------|----------------|
| **Alchemy** | 免费档约 300M compute units/月，个人和小项目通常够用 | [alchemy.com](https://www.alchemy.com/) 注册 → Create App → 复制 HTTPS URL | `MAINNET_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY`，`RPC_URL_1` 同上；其他链用对应 Alchemy 链 URL |
| **Infura** | 免费档约 10 万次/天 | [infura.io](https://infura.io/) 注册 → Create Project → 复制 Project ID | `MAINNET_RPC_URL=https://mainnet.infura.io/v3/YOUR_PROJECT_ID`，`RPC_URL_1` 同上 |
| **QuickNode** | 免费试用，之后按用量计费 | [quicknode.com](https://www.quicknode.com/) 创建 endpoint | 配置 `QUICKNODE_ENDPOINT_NAME` 与 `QUICKNODE_ENDPOINT_TOKEN`，后端会为支持的链自动拼 URL（见 rpcConfig） |
| **Ankr** | 公共 RPC 无需 key，有速率限制；付费档更高限额 | [ankr.com](https://www.ankr.com/rpc/) | 直接用公共 URL 时在 `rpcConfig.ts` 的 FALLBACK 里已是 `https://rpc.ankr.com/eth` 等；若要 Ankr 付费档，用其提供的带 key 的 URL 填到 `RPC_URL` / `RPC_URL_1` |
| **LlamaNodes / NodeReal / GetBlock** | 各有免费档或按用量计费 | 各自官网注册 | 拿到 HTTPS RPC URL 后填入 `MAINNET_RPC_URL` 或 `RPC_URL_{chainId}` |

**本项目环境变量优先级**（见 `backend/src/utils/rpc.ts`）：

1. `RPC_URL_{chainId}`（如 `RPC_URL_1`、`RPC_URL_137`）
2. `RPC_URL`（通用）
3. `MAINNET_RPC_URL`（仅 chainId 1）
4. QuickNode（若配置了 `QUICKNODE_*`）
5. 代码里的 `FALLBACK_RPC_URLS`（公共 RPC，可能限速）

---

## 3. 公共 RPC（零注册，通常有限速）

不想注册时，可直接用公共 RPC；**不限请求次数但会限速**，高并发或频繁调用可能被限或超时。

- [Chainlist](https://chainlist.org/)：按链选 Public RPC，复制 URL。
- 本项目已为多条链配置了 FALLBACK 公共 URL（如 Ankr、各链官网），**不填任何 `RPC_URL` / QuickNode 时**会自动使用这些 fallback。

若你希望「尽量不依赖外部、仅必要时用 RPC」，可以：

- **平时**：`USE_LOCAL_ONLY=true`，不配 RPC 或只配公共 RPC，仅在做 Swap/Send/Approval 时偶尔用。
- **需要稳定、少限速**：用 Alchemy/Infura 免费档，或自建节点，把对应 URL 填到 `MAINNET_RPC_URL` 和 `RPC_URL_1`（及其他链的 `RPC_URL_{chainId}`）。

---

## 4. 本项目配置小结

| 需求 | 建议 |
|------|------|
| **生产环境（最符合生产实际）** | 托管 RPC 付费档（Alchemy/QuickNode/Chainstack）或主网自建 + 其余托管；为常用链配置 `RPC_URL_{chainId}`，不依赖 FALLBACK 作主源 |
| 完全不想被第三方限流 | 自建节点，`MAINNET_RPC_URL` / `RPC_URL_1` 指向本机节点 |
| 高限额、少限制、免运维 | Alchemy 或 Infura 免费档，URL 填到 `MAINNET_RPC_URL`、`RPC_URL_1` |
| 多链统一入口 | QuickNode 配置 `QUICKNODE_ENDPOINT_NAME` + `QUICKNODE_ENDPOINT_TOKEN` |
| 零注册、接受限速 | 不配 RPC 或留空，使用代码内 FALLBACK 公共 RPC（不建议生产主源） |

本地优先说明见：[LOCAL_FIRST_AND_RPC.md](./LOCAL_FIRST_AND_RPC.md)。
