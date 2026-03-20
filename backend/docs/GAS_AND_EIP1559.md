# Gas 与 Infura 使用说明

## 1. Gas 是什么

Gas 是一种用于衡量在区块链网络上执行操作（例如执行智能合约或发送交易）所需计算量的单位。用户执行操作时必须支付 Gas 费用，Gas 费用根据操作所需的计算资源计算得出，用于补偿执行请求的矿工。

用户支付的金额等于消耗的 Gas 单位数乘以 Gas 单价。对于以太坊而言，这指的是用户愿意为每单位 Gas 支付的以太币数量。Gas 单价由用户设定，是决定用户交易在网络上优先级的重要因素。

用户还可以设置 **gas 上限**，即用户愿意在单笔交易或智能合约中花费的最大 gas 金额。这可以作为一种安全机制，防止用户在单笔交易中意外超支。

---

## 2. 开始使用 Infura

Infura 是 MetaMask 的一项服务，提供一套全面的服务来简化 dapp 和 [Snap 应用](https://docs.metamask.io/snaps/) 的开发。请在 [MetaMask 开发者网站](https://developer.metamask.io/register) 上注册一个账号。

要激活您的帐户，请点击发送到您邮箱的链接验证您的电子邮件地址。

根据您的套餐，Infura 允许使用以下数量的 API 密钥：

- **免费方案**：允许使用一个 API 密钥。
- **开发者方案**：最多允许五个 API 密钥。
- **团队套餐及以上**：API 密钥数量无限制。

更多信息请参阅 [Infura 定价信息](https://www.infura.io/pricing)。

### 2.1 查看您的 API 密钥

验证成功后，您将被引导至 [MetaMask 开发者控制面板](https://docs.metamask.io/developer-tools/dashboard/)，在此可查看或配置 API 密钥。Infura 会自动生成 **「我的第一个密钥」** API 密钥。

选择「我的第一个密钥」或「配置」链接以查看 API 密钥设置。在「所有端点」选项卡中，默认情况下所有网络端点均已启用，可查看 API 密钥。

### 2.2 发送请求

发送请求时请使用 API 密钥。所有请求均为 **POST** 请求；请将 `<YOUR-API-KEY>` 替换为您自己的 API 密钥。可使用 [curl](https://docs.metamask.io/services/concepts/curl/) 或 [Postman](https://www.postman.com/downloads/)（Windows 用户推荐）等工具。

**获取当前区块编号：**

```bash
curl https://mainnet.infura.io/v3/<YOUR-API-KEY> \
  -X POST \
  -H "Content-Type: application/json" \
  --data '{"jsonrpc": "2.0", "id": 1, "method": "eth_blockNumber", "params": []}'
```

示例回复：`{"jsonrpc": "2.0", "id": 1, "result": "0xde5fba"}`。`result` 为十六进制（前缀 `0x`），如将 `de5fba` 转为十进制可得当前区块号（如 14573498）。

**查看指定合约的以太币余额：**

```bash
curl https://mainnet.infura.io/v3/<YOUR-API-KEY> \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc": "2.0", "method": "eth_getBalance", "params": ["0x00000000219ab540356cBB839Cbe05303d7705Fa", "latest"], "id": 1}'
```

返回结果为合约余额的十六进制值，单位为 **wei**（以太币最小单位）。

### 2.3 保护好您的 API 密钥

在控制面板中选择「配置」可配置 [安全设置](https://docs.metamask.io/developer-tools/dashboard/how-to/secure-an-api/api-key/)（可选）。例如可要求 API 请求包含 API 密钥和/或 [JWT](https://docs.metamask.io/services/how-to/json-web-token-jwt/)。

### 2.4 查看项目统计与信用额度

- **统计信息**：控制面板显示每日请求与信用额度使用概览；选择「查看统计信息」或左侧「统计信息」可 [查看 API 请求统计](https://docs.metamask.io/developer-tools/dashboard/how-to/dashboard-stats/)。
- **信用额度**：选择「查看使用情况」可 [查看更详细的信用额度使用情况](https://docs.metamask.io/developer-tools/dashboard/how-to/credit-usage/)。

### 2.5 管理账户

在左侧导航栏「设置」中可：设置 [每日限额通知](https://docs.metamask.io/services/how-to/avoid-rate-limiting/#tips-to-avoid-rate-limiting)（避免限流）、在「账单」中管理账单信息等。

---

## 3. EIP-1559 与 Gas 价格

[以太坊伦敦硬分叉](https://eips.ethereum.org/EIPS/eip-1559) 通过实施 **EIP-1559** 改变了区块链的交易费用模型，改变了用户在以太坊网络和其他 EVM 链上支付 gas 费用的方式。

- **EIP-1559 之前**：用户指定 **gas 价格**（愿意为打包交易支付的金额），拍卖式系统导致 gas 价格经常波动。
- **EIP-1559 之后**，gas 价格被两个新值所取代：
  - **基础手续费**：每笔交易被打包进区块的最低手续费，由网络计算并受前一区块包含的交易数量影响。基础手续费会被**销毁**，使以太坊具有通缩特性。
  - **最高优先手续费**：可选的交易手续费，用于将交易优先级提升至高于其他交易，这笔费用支付给矿工。

---

## 4. Gas API

[Gas API](https://docs.metamask.io/services/reference/gas-api/) 是一款为受支持网络提供**实时 Gas 价格**的工具，使用户能够根据[当前费率](https://docs.metamask.io/services/concepts/gas/)和 [EIP-1559](https://eips.ethereum.org/EIPS/eip-1559) 引入的复杂性来确定执行交易的最佳时间。

- **支持的网络**：[查看 Gas API 支持的网络列表](https://docs.metamask.io/services/get-started/endpoints/#gas-api)。
- **快速入门**：[如何快速连接和调用 Gas API](https://docs.metamask.io/services/reference/gas-api/quickstart/)。
- **REST API**：[与 Gas API 通信的 API 参考](https://docs.metamask.io/services/reference/gas-api/api-reference/)。
- **创建 API 密钥**：[如何创建和保护 API 密钥](https://docs.metamask.io/developer-tools/dashboard/get-started/create-api/)。

使用 Gas API 可以优化交易、提高速度和成本效益；开发人员可实时了解 Gas 市场情况，并就交易费用做出更明智的决策。

---

## 5. 本项目中 Gas 与 Infura 的用法

| 用途 | 实现位置 | 说明 |
|------|----------|------|
| **主网 Gas 价格** | `backend/src/services/quoteService.blockchain.ts` 的 `getGasPrice(chainId)` | 优先级：Infura Gas API（已配置且 chainId 在支持列表）→ 本地配置 defaultGasPrices → RPC `provider.getGasPrice()` → 20 gwei 兜底 |
| **Infura Gas API 集成** | `backend/src/services/infuraGasService.ts` | 当配置 `INFURA_GAS_API_URL` 时，对文档支持链（1, 10, 137, 8453, 42161 等）请求 `.../networks/{chainId}/suggestedGasFees`，取 medium 档用于报价与交易 gas 估算；与 [INFURA_ENDPOINTS.md](./INFURA_ENDPOINTS.md) 一致 |
| **报价中的 gas 费用** | `quoteService.ts`、`quoteService.orderUtils.ts` | 使用 `getGasPrice` 与 `estimateGasUsage` 计算 gasFee、gasPriceWei 等 |
| **Swap / Send / Approval** | `swapService.ts`、`sendService.ts`、`approvalService.ts` | 构建交易时使用 `getGasPrice` 或 RPC `estimateGas` + `getGasPrice` 做 gas 估算与上限设置 |
| **主网 RPC（Infura）** | `.env.defaults` 中 `MAINNET_RPC_URL`、`RPC_URL_1`、`REACT_APP_*` | 主网请求发往 `https://mainnet.infura.io/v3/<YOUR-API-KEY>`，与上述 curl 示例一致 |

环境变量见 `.env.defaults`：`INFURA_GAS_API_URL`（Infura Gas API 基础 URL）、`REACT_APP_INFURA_KEY` / `INFURA_KEY`、`MAINNET_RPC_URL` / `RPC_URL_1`。  
RPC 与 API 来源配置见 [RPC_API_SOURCES.md](./RPC_API_SOURCES.md)。
