# 链 ID 同步指南

## 概述

本文档说明如何保持后端链 ID 配置与前端支持的链同步。**链 ID 的单一数据源**为 `server/src/constants/chainAddresses.ts`。

## 配置文件位置

### 1. 统一链 ID 定义（单一数据源）

**文件**: `server/src/constants/chainAddresses.ts`

- `SUPPORTED_CHAIN_IDS` / `SUPPORTED_TESTNET_CHAIN_IDS` / `ALL_CHAIN_IDS`：支持的链 ID 列表
- `CHAIN_ID_TO_CHAIN`：chainId → Chain 枚举映射
- `getChainFromChainId()`、`isUniverseChainId()`：校验与转换
- **与前端** `packages/uniswap/src/features/chains/types.ts` 中 `UniverseChainId` / `ALL_CHAIN_IDS` 保持一致

### 2. Quote Service 配置

**文件**: `server/src/services/config/quoteServiceConfig.ts`

- 链列表来自 `chainAddresses.ALL_CHAIN_IDS`，无需单独维护链 ID 列表
- `gasPriceMultiplierOverrides`：每链 Gas 价格乘数（与 ALL_CHAIN_IDS 一致，fallback 1.0）
- `defaultBlockNumberOverrides`：每链默认区块号（与 ALL_CHAIN_IDS 一致，fallback 0）
- `defaultGasPriceWeiOverrides`：每链默认 Gas 价格 wei 字符串（与 ALL_CHAIN_IDS 一致，fallback '100000'）
- 通过 `buildRecordFromChainList(ALL_CHAIN_IDS, fallback, overrides)` 生成最终 `gasPriceMultipliers` / `defaultBlockNumbers` / `defaultGasPrices`

### 3. 地址配置

**文件**: `server/src/services/quoteService.addresses.ts`

- 使用的链/地址应与 `chainAddresses.ts` 一致

### 4. 区块链工具

**文件**: `server/src/services/quoteService.blockchain.ts`

- 区块号、Gas 价格仅使用本地/配置（无外网 RPC）；代币价格来自本地数据

## 添加新链的步骤

### 步骤 1: 更新链 ID 定义（唯一必改处）

在 `server/src/constants/chainAddresses.ts` 中：

- 在 `SUPPORTED_CHAIN_IDS` 或 `SUPPORTED_TESTNET_CHAIN_IDS` 中追加新链（如 `ChainId._12345`）
- 在 `CHAIN_ID_TO_CHAIN` 中增加 `[ChainId._12345]: ChainEnum.NewChain`
- 如有需要，补充 `WRAPPED_NATIVE_CURRENCY_ADDRESSES`、`NATIVE_CURRENCY_BY_CHAIN_ID` 等

### 步骤 2: 更新 Quote Service 配置

在 `server/src/services/config/quoteServiceConfig.ts` 中，在三个 override 表中**各增加一行**（顺序与 ALL_CHAIN_IDS 一致）：

```typescript
// gasPriceMultiplierOverrides（默认 1.0，可按链调整）
[ChainId._12345]: 1.0, // NewChain

// defaultBlockNumberOverrides（默认 0，建议填合理区块号）
[ChainId._12345]: 1000000, // NewChain: 1M

// defaultGasPriceWeiOverrides（默认 '100000'，建议填该链典型 wei）
[ChainId._12345]: '100000', // NewChain
```

`ChainId` 从 `../../constants/chainAddresses.js` 导入；链列表已由 `ALL_CHAIN_IDS` 决定，只需补全 override 表即可。

### 步骤 3: 其他配置（按需）

- **quoteService.addresses.ts**：若该链需参与报价，更新 `SUPPORTED_CHAINS_TYPE`、`WRAPPED_NATIVE_CURRENCY_ADDRESSES` 等
- **quoteService.blockchain.ts**：若需该链原生代币展示，更新 `getNativeDisplayByChainId` 所用数据（或 `chainAddresses.NATIVE_CURRENCY_BY_CHAIN_ID`）

### 步骤 4: 验证

1. `tsc --noEmit` 通过
2. Lint 通过
3. 确认 `quoteServiceConfig.ts` 三个 override 表与 `chainAddresses.ALL_CHAIN_IDS` 链数量与顺序一致

## 当前支持的链（与 chainAddresses.ALL_CHAIN_IDS 一致）

| 链名称 | Chain ID | 配置状态 |
| -------- | ---------- | ---------- |
| Ethereum Mainnet | 1 | ✅ |
| Unichain | 130 | ✅ |
| Polygon | 137 | ✅ |
| Arbitrum One | 42161 | ✅ |
| Optimism | 10 | ✅ |
| Base | 8453 | ✅ |
| BNB Chain | 56 | ✅ |
| Blast | 81457 | ✅ |
| Avalanche | 43114 | ✅ |
| Celo | 42220 | ✅ |
| World Chain | 480 | ✅ |
| Soneium | 1868 | ✅ |
| Zora | 7777777 | ✅ |
| zkSync Era | 324 | ✅ |
| Solana | 10143 | ✅ |
| Sepolia | 11155111 | ✅ |
| Unichain Sepolia | 196 | ✅ |
| Monad Testnet | 1301 | ✅ |

## 同步检查清单

在每次更新链配置后，请检查：

- [ ] `chainAddresses.ts` - SUPPORTED_CHAIN_IDS / SUPPORTED_TESTNET_CHAIN_IDS 已更新
- [ ] `chainAddresses.ts` - CHAIN_ID_TO_CHAIN 等映射已更新（如需要）
- [ ] `quoteServiceConfig.ts` - gasPriceMultiplierOverrides 已包含新链（与 ALL_CHAIN_IDS 一致）
- [ ] `quoteServiceConfig.ts` - defaultBlockNumberOverrides 已包含新链
- [ ] `quoteServiceConfig.ts` - defaultGasPriceWeiOverrides 已包含新链
- [ ] `quoteService.addresses.ts` - 已更新（如需要）
- [ ] TypeScript 编译通过
- [ ] Lint 检查通过

## 注意事项

1. **单一数据源**：链 ID 列表以 `chainAddresses.ts` 为准，不要在其他处维护一份链 ID 列表
2. **使用 ChainId 常量**：在 quoteServiceConfig 等处使用 `ChainId._xxx`（从 chainAddresses 导入），避免裸数字
3. **顺序一致**：quoteServiceConfig 中三个 override 表顺序与 `ALL_CHAIN_IDS` 一致，便于对照与新增
4. **文档**：新增链时在注释中标明链名称与用途

## 前端同步

前端支持的链定义在：

- `packages/uniswap/src/features/chains/types.ts` - UniverseChainId、ALL_CHAIN_IDS
- 后端 `chainAddresses.ts` 与前端该文件保持取值与顺序一致

确保后端 `ALL_CHAIN_IDS` 与前端支持的链 ID 匹配。
