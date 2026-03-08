# Token Lists 与链分类说明

本文档说明项目中与代币列表、链配置相关的目录与文件，以及各链的层级（L1/L2）分类。

---

## 1. token-list-bridge-utils / INPUT_URL

`packages/token-list-bridge-utils/INPUT_URL/` 下存放从外部拉取的**链与代币数据快照**，供构建与桥接逻辑使用。

### 1.1 arbitrum-token-lists（Arbitrum 生态）

- **路径**：`INPUT_URL/github.com/OffchainLabs/arbitrum-token-lists/`
- **对应网络**：Arbitrum（以太坊 L2），不是比特币。
- **主要文件**：
  - **orbitChainsData.json**：Arbitrum Orbit 链配置（mainnet + testnet 数组合并）。每条为一条 Orbit 链的元数据：chainId、rpcUrl、ethBridge、tokenBridge、bridgeUiConfig、nativeToken（可选）等。
  - 脚本 `fetchOrbitChainsData.ts` 从 [arbitrum-portal](https://github.com/OffchainLabs/arbitrum-portal) 拉取该数据并写入本地。
- **用途**：生成多链 token list、桥接工具、按 chainId 取 RPC 等。

### 1.2 chainlist.org（多链元数据）

- **路径**：`INPUT_URL/chainlist.org/rpcs.json`
- **含义**：chainlist.org 的**链列表**快照，不是某一条区块链本身；是「多条区块链的元数据集合」。
- **元数据**：描述各条链的信息（关于数据的数据），如 chainId、名称、RPC、区块浏览器、原生代币等，而非链上交易/区块内容。
- **内容**：一个 JSON 数组，包含大量主网与测试网（如 Ethereum Mainnet、Arbitrum、BSC、Polygon 等），每条链含 `name`、`chainId`、`rpc`、`nativeCurrency`、`explorers` 等。
- **当前状态**：项目中暂无代码直接引用该文件，可作为按 chainId 查 RPC/链信息的参考数据。

---

## 2. arbitrum-portal 与仅主网 Orbit 链

- **arbitrum-portal**：OffchainLabs 的桥/门户仓库，是 orbitChainsData 的**上游来源**（无单独的「链 1 仓库」）。
- **orbitChainsData.json**：含 `mainnet` 与 `testnet` 两个数组，分别为主网 Orbit 链列表与测试网 Orbit 链列表，不是同一条链。
- **orbitChainsDataMainnet.json**：仅包含 `mainnet` 数组的版本（仅主网 Orbit 链），结构与现有消费格式一致：`{ "data": [ ... ] }`。

---

## 3. default-token-list 各链分类

`packages/default-token-list/src/tokens/` 下按链一个 JSON 文件，列出该链上的代币。按链类型分类如下。

### 3.1 以太坊 L2（二层，结算在以太坊上）

| 文件 | 链 | chainId |
|------|-----|---------|
| arbitrum.json | Arbitrum One | 42161 |
| optimism.json | Optimism | 10 |
| base.json | Base | 8453 |
| zksync.json | zkSync Era | 324 |
| blast.json | Blast | 81457 |
| zora.json | Zora | 7777777 |
| worldchain.json | World Chain | — |
| unichain.json | Unichain | — |
| xlayer.json | X Layer (OKX) | — |
| **soneium.json** | **Soneium** | **1868** |

### 3.2 独立 L1（自有共识，EVM 兼容）

| 文件 | 链 |
|------|-----|
| bnb.json | BNB Chain (BSC) |
| polygon.json | Polygon PoS |
| avalanche.json | Avalanche C-Chain |
| celo.json | Celo |

### 3.3 以太坊 L1 及测试网

| 文件 | 说明 |
|------|------|
| mainnet.json | 以太坊主网（chainId 1） |
| sepolia.json | 以太坊测试网 |
| goerli.json / ropsten.json / rinkeby.json / kovan.json | 已弃用或逐步弃用的测试网 |
| mumbai.json | Polygon 测试网（已弃用） |

### 3.4 非 EVM

| 文件 | 说明 |
|------|------|
| solana.json | Solana |

---

## 4. 前端 Bridging 与 response.tokens

桥接入口通过 `useTradingApiSwappableTokensQuery` 请求可桥接 token 列表，前端用 **response.tokens** 推导「可桥接目标 chainId 集合」。

### 4.1 请求参数

在 `packages/uniswap/src/features/bridging/hooks/chains.ts` 中，请求固定为：

- **tokenIn**: `NATIVE_ADDRESS_FOR_TRADING_API`（0x0000...）
- **tokenInChainId**: `ChainId._1`（1，以太坊主网）

即：始终以「主网 + 原生 ETH」查询可桥接目标列表。

### 4.2 后端主网原生 ETH 的返回逻辑

当 `tokenInChainId === 1` 且 `tokenIn` 为原生地址时，`backend/.../swappableTokensService.ts` 返回：

1. **用 ETH 结算的 L2**：`ETH_CHAIN_DISPLAY_ORDER` 中（去掉 chain 1）各链的原生代币，如 Arbitrum、Optimism、Base、Blast、Zora、ZkSync、WorldChain、Unichain 等。
2. **BNB (56)**：主网 ETH 在 BNB 上的桥接形态 **Binance-Peg WETH**（`0x2170Ed0880ac9A755fd29B2688956BD959F933F8`）。

以上链 ID 由 `swappableTokensConfig.ts` 的 `ETH_CHAIN_DISPLAY_ORDER`、`BNB_CHAIN_ID` 等配置决定，前端无需改动，直接使用 `response.tokens` 的 `chainId` 即可。

### 4.3 前端对 response.tokens 的使用

| 位置 | 用法 |
|------|------|
| **chains.ts** | `bridgingTokens?.tokens` → 用 `t.chainId` 得到可桥接 chainId 集合 |
| **useBridgingSupportedChainIds()** | `(bridgingTokens?.tokens ?? []).map((t) => toSupportedChainId(t.chainId)).filter(...)` → 可桥接链 ID 列表 |
| **useNumBridgingChains()** | `new Set(...tokens.map(t => t.chainId)).size + 1` → 可桥接链数量 |
| **useIsBridgingChain(chainId)** | 用上述 chainId 集合判断某 chainId 是否可桥接 |
| **tokens.ts** | `bridgingTokens?.tokens` 用于选可桥接 token、按余额选链等逻辑 |

总结：前端完全依赖 `response.tokens` 中每条 token 的 `chainId` 来得到「主网可桥接到的目标网络」，后端返回哪些 chainId，前端即展示哪些链。

---

## 5. 概念速查

- **Chainlist**：链的目录/列表（多链元数据），不是某一条区块链。
- **orbitChainsData**：Arbitrum Orbit 链的配置列表（链列表），不是代币列表。
- **mainnet.json（default-token-list）**：以太坊主网上的**代币列表**；orbitChainsDataMainnet 是 **Orbit 主网链的列表**，二者不同。
- **L2**：结算在以太坊上的 Rollup 等二层；**独立 L1**：自有共识、仅 EVM 兼容的链（如 BSC、Polygon PoS、Avalanche）。

---

*文档基于当前仓库结构与常见链分类整理，若链类型有官方变更请以官方为准。*
