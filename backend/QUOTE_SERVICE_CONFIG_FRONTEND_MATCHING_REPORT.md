# Quote Service Config 前端匹配报告

## 概述

本文档说明 `server/src/services/config/quoteServiceConfig.ts` 与前端的关系和匹配情况。

## 配置类型说明

### 后端配置 (`quoteServiceConfig.ts`)

这是**后端内部配置**，主要用于：

1. **Gas 估算配置**：`baseGasUsage` (150000), `additionalGasPerHop` (50000)
2. **Gas 价格默认值**：`defaultGasPrices` (各链的默认 gas 价格，单位：wei)
3. **超时和重试配置**：`rpcTimeout`, `maxRetries`, `retryDelay`
4. **缓存配置**：`enableCache`, `cacheTTL`
5. **默认区块号**：`defaultBlockNumbers` (RPC 不可用时的回退值)

### 前端期望的数据

前端主要关注后端返回的以下字段（来自 `ClassicQuoteData`）：

- `gasUseEstimate?: string` - Gas 使用估算值
- `gasUseEstimateUSD?: string` - Gas 使用估算值（USD）
- `gasUseEstimateQuote?: string` - Gas 使用估算值（代币单位）
- `gasPriceWei?: string` - Gas 价格（wei）

前端有自己的 fallback gas limits：

- `APPROVE_FALLBACK_GAS_LIMIT_IN_GWEI = 65_000` (用于 approve 操作)
- `WRAP_FALLBACK_GAS_LIMIT_IN_GWEI` (用于 wrap 操作)

## 匹配情况

### ✅ 已匹配的配置

1. **链 ID 覆盖**：
   - 后端配置覆盖了前端支持的主要链：
     - Ethereum (1)
     - Optimism (10)
     - BNB Chain (56)
     - Polygon (137)
     - Arbitrum (42161)
     - Base (8453)
     - Avalanche (43114)

2. **Gas 估算值范围**：
   - 后端 `baseGasUsage: 150000` 是合理的单跳交易 gas 估算值
   - 前端期望的 gas 估算值通常在 100000-300000 范围内
   - ✅ **匹配**

3. **Gas 价格默认值**：
   - Ethereum: 20 gwei (`20000000000` wei) ✅ 合理
   - Optimism: 0.0001 gwei (`100000` wei) ✅ 合理（L2 链 gas 价格低）
   - Arbitrum: 0.0001 gwei (`100000` wei) ✅ 合理（L2 链 gas 价格低）
   - Base: 0.0001 gwei (`100000` wei) ✅ 合理（L2 链 gas 价格低）
   - Polygon: 30 gwei (`30000000000` wei) ✅ 合理
   - BNB Chain: 3 gwei (`3000000000` wei) ✅ 合理
   - Avalanche: 25 nAVAX (`25000000000` wei) ✅ 合理

### ⚠️ 需要注意的点

1. **Gas 价格单位**：
   - 后端配置使用 `wei` 作为单位（字符串格式）
   - 前端期望 `gasPriceWei?: string` 也是 wei 单位
   - ✅ **单位一致**

2. **Gas 估算计算**：
   - 后端使用 `estimateGasUsage()` 函数计算 gas 使用量
   - 公式：`baseGas + (hops - 1) * additionalGasPerHop * multiplier`
   - 前端直接使用后端返回的 `gasUseEstimate` 值
   - ✅ **计算逻辑合理**

3. **链 ID 扩展性**：
   - 如果前端添加新的链支持，后端配置需要同步更新
   - 建议：保持 `defaultGasPrices` 和 `defaultBlockNumbers` 与前端支持的链同步

## 建议

### 1. 保持链 ID 同步

链 ID 单一数据源为 `server/src/constants/chainAddresses.ts`（ALL_CHAIN_IDS）。  
确保 `quoteServiceConfig.ts` 中三个 override 表（`gasPriceMultiplierOverrides`、`defaultBlockNumberOverrides`、`defaultGasPriceWeiOverrides`）与 **ALL_CHAIN_IDS** 链数量与顺序一致。新增链时先改 chainAddresses，再在三个表中各加一行。详见 **server/CHAIN_ID_SYNC_GUIDE.md**。

### 2. Gas 价格更新

定期更新 `defaultGasPrices` 以反映实际链的 gas 价格趋势：

- 可以通过环境变量或配置文件动态更新
- 建议从链上 RPC 获取实时 gas 价格作为主要来源

### 3. 文档化

在配置文件中添加注释说明：

- 每个链的 gas 价格来源
- 默认区块号的更新频率
- Gas 估算公式的说明

## 总结

**状态**: ✅ **配置合理，与前端匹配**

`quoteServiceConfig.ts` 是后端内部配置，不直接对应前端的配置类型，但：

- ✅ Gas 估算值在合理范围内
- ✅ Gas 价格默认值与实际链匹配
- ✅ 链 ID 覆盖了前端支持的主要链
- ✅ 单位一致（wei）

**建议**: 保持链 ID 配置与前端支持的链同步，定期更新 gas 价格默认值。
