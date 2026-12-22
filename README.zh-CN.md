# @tronlink/core

> 面向 TRON 和 Ethereum 的底层钱包引擎，由 [TronLink 浏览器扩展](https://www.tronlink.org/) 使用，也可嵌入任意 TypeScript/JavaScript 运行环境。

[![npm](https://img.shields.io/npm/v/@tronlink/core.svg)](https://www.npmjs.com/package/@tronlink/core)
[![许可证](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/node-24.22.1-brightgreen.svg)](#prerequisites)
[![TypeScript](https://img.shields.io/badge/TypeScript-%3E%3D4.9-blue.svg)](https://www.typescriptlang.org/)

---

<a id="overview"></a>

## 概述

[`@tronlink/core`](https://www.npmjs.com/package/@tronlink/core) 是为 TronLink 提供支持的基础钱包功能层，具备以下能力：

- **HD（分层确定性）账户派生**：使用同一助记词派生 TRON 和 EVM 链账户。
- **交易、消息及 EIP-712 类型化数据签名**，支持两类区块链生态。
- 通过 WebHID 实现 **Ledger 硬件钱包集成**，支持 TRX 和 ETH 应用。
- **地址及签名验证工具**。
- **保护隐私的使用统计分析模块**，其设计与保障机制记录于 [`PRIVACY.md`](./PRIVACY.md)。

该软件包是 **非托管、无状态的**：除非嵌入它的应用明确选择持久化存储，否则私钥、助记词或地址不会离开宿主进程。软件包采用 **Apache-2.0** 许可协议发布，其源码完全开放供审计。

---

## 目录

- [安装](#installation)
- [前置条件](#prerequisites)
- [快速开始](#quick-start)
  - [生成助记词并派生账户](#generate-a-mnemonic-and-derive-accounts)
  - [签名 EVM 交易](#sign-an-evm-transaction)
  - [签名 TRON 交易](#sign-a-tron-transaction)
  - [签名类型化数据（EIP-712）](#sign-typed-data-eip-712)
- [公共 API](#public-api)
- [硬件钱包（Ledger）支持](#hardware-wallet-ledger-support)
- [匿名分析模块](#anonymous-analytics-module)
- [工程目录结构](#project-structure)
- [构建与开发](#build--development)
- [测试](#testing)
- [软件包验证（GPG）](#package-verification-gpg)
- [版本与发布](#versioning--releases)
- [隐私](#privacy)
- [许可证](#license)

---

<a id="installation"></a>

## 安装

该软件包已发布至 npm：<https://www.npmjs.com/package/@tronlink/core>

```bash
# npm
npm install @tronlink/core

# yarn
yarn add @tronlink/core

# pnpm
pnpm add @tronlink/core
```

同时提供 **CommonJS** 和 **ESM** 两种入口：

| 模块系统 | 入口 |
| --- | --- |
| CommonJS | `dist/commonjs/index.js` |
| ESM | `dist/esm/index.js` |

软件包包含 TypeScript 类型声明文件（`.d.ts`）。

---

<a id="prerequisites"></a>

## 前置条件

| 工具 | 要求版本 |
| --- | --- |
| Node.js | `24.22.1` |
| pnpm | `10.12.4`（用于开发） |
| TypeScript | `>= 4.9.5`（TypeScript 使用者） |

在浏览器中使用时，需要能够处理 Node.js polyfill 的打包工具。本软件包依赖 `buffer`、`crypto` 和 `stream` 兼容层；内部使用的配置见 `webpack.config.js`。

---

<a id="quick-start"></a>

## 快速开始

<a id="generate-a-mnemonic-and-derive-accounts"></a>

### 生成助记词并派生账户

```ts
import { BaseWallet, TronWallet, EvmWallet } from '@tronlink/core';

const mnemonic = BaseWallet.generateRandomMnemonic();

// TRON
const tron = new TronWallet();
const tronPath       = tron.derivePath({ accountIndex: 0, addressIndex: 0 });
const tronPrivateKey = tron.derivePrivateKey({ mnemonic, path: tronPath });
const tronAddress    = tron.getAddressBy({ privateKey: tronPrivateKey });

// EVM
const evm = new EvmWallet();
const evmPath        = evm.derivePath({ accountIndex: 0, addressIndex: 0 });
const evmPrivateKey  = evm.derivePrivateKey({ mnemonic, path: evmPath });
const evmAddress     = evm.getAddressBy({ privateKey: evmPrivateKey });
```

新生成的助记词、两个私钥及两个地址均在 **进程内部** 生成，不会通过网络发送任何数据。

<a id="sign-an-evm-transaction"></a>

### 签名 EVM 交易

```ts
import { EvmWallet } from '@tronlink/core';

const wallet = new EvmWallet();

const common = wallet.getCommonConfiguration({
  isSupportsEIP1559: true,
  chain: 'mainnet',
  chainId: 1,
  chainName: 'Ethereum',
});

const signed = wallet.signTransaction({
  privateKey,
  data: { common, unSignedTransaction },
});

// Optional verification
const ok = wallet.verifyEthTransactionSign(unSignedTransaction, signed.rsv, address);
```

<a id="sign-a-tron-transaction"></a>

### 签名 TRON 交易

```ts
import { TronWallet } from '@tronlink/core';

const wallet = new TronWallet();

const signed = wallet.signTransaction({
  privateKey,
  data: rawTransaction,
});

// Or generic signer with options (multi-sig, permission, signMessageV2 ...)
const sig = wallet.sign({
  privateKey,
  data: payload,
  options: {
    nodeInfo,
    isMultiSign: false,
    permissionId: 0,
    isSignMessageV2: true,
  },
});
```

<a id="sign-typed-data-eip-712"></a>

### 签名类型化数据（EIP-712）

```ts
// EVM
evmWallet.signTypedData({ privateKey, data: typedData });

// TRON
tronWallet.signTypedData({ privateKey, data: typedData });
```

更多端到端示例位于 [`demo/`](./demo) 目录：

- [`demo/create_account.ts`](./demo/create_account.ts) — 助记词及密钥派生。
- [`demo/evm_signature.ts`](./demo/evm_signature.ts) — EVM 交易、消息及类型化数据签名。
- [`demo/tron_signature.ts`](./demo/tron_signature.ts) — TRON 交易、消息及类型化数据签名。
- [`demo/user_statistics.ts`](./demo/user_statistics.ts) — 匿名统计分析模块的接入示例。

运行示例：

```bash
cd demo
pnpm install
./node_modules/ts-node/dist/bin.js create_account.ts
```

---

<a id="public-api"></a>

## 公共 API

软件包通过 `src/index.ts` 重新导出以下模块：

| 模块 | 导出内容 |
| --- | --- |
| `base_wallet` | `BaseWallet`、`DeviceStatusType` |
| `evm_wallet` | `EvmWallet`、`LedgerEvmSigner`、`LedgerEthWebHid`、`LedgerEthHidStatusChecker` |
| `tron_wallet` | `TronWallet`、`LedgerTrxSigner`、`LedgerTrxWebHid`、`LedgerTrxHidStatusChecker` |
| `utils` | `httpProxy` |
| `userStatistics` | `getAndUpdateAddressAssetPrecipitation`、`getAndUpdateTransactionRecord`、`checkAndReportXY`，以及类型（`ExternalDependencies`、`BalanceInfo`、`TransactionRecord` 等） |

### `BaseWallet`（静态辅助方法）

| 方法 | 用途 |
| --- | --- |
| `BaseWallet.generateRandomMnemonic()` | 生成新的 BIP-39 助记词。 |

### `TronWallet` / `EvmWallet`（各链钱包）

| 方法 | 用途 |
| --- | --- |
| `derivePath(opts)` | 构建 BIP-44 派生路径。 |
| `derivePrivateKey(opts)` | 从 `{ mnemonic, path }` 派生私钥。 |
| `getAddressBy(opts)` | 计算相应区块链的账户地址。 |
| `validateAddress(opts)` | 验证地址字符串。 |
| `signTransaction(opts)` | 对相应区块链的交易进行签名。 |
| `signMessage(opts)` | 对 UTF-8 消息进行签名。 |
| `signTypedData(opts)` | 对 EIP-712 / TIP-712 类型化数据进行签名。 |
| `sign(opts)` *（TRON）* | 使用 `SignOptions` 的通用签名方法。 |
| `verifyEthTransactionSign(...)` *（EVM）* | 验证已签名的交易。 |
| `verifyEthMessageSign(...)` *（EVM）* | 验证已签名的消息。 |
| `getCommonConfiguration(opts)` *（EVM）* | 构建 `@ethereumjs/common` 配置。 |

所有签名方法都是 **仅依赖其输入的纯函数**：接受私钥及待签名数据，返回签名结果，不产生存储或网络方面的副作用。

---

<a id="hardware-wallet-ledger-support"></a>

## 硬件钱包（Ledger）支持

两种网络均支持通过 WebHID 连接 Ledger 设备。两条链的连接生命周期相同——连接、读取状态、签名——仅签名器类不同。

```ts
import {
  LedgerEthWebHid, LedgerEvmSigner, LedgerEthHidStatusChecker,
  LedgerTrxWebHid, LedgerTrxSigner, LedgerTrxHidStatusChecker,
} from '@tronlink/core';
```

| 类 | 职责 |
| --- | --- |
| `LedgerEthWebHid` / `LedgerTrxWebHid` | 初始化 WebHID 传输连接。 |
| `LedgerEvmSigner` / `LedgerTrxSigner` | 基于传输层的高级签名器。 |
| `LedgerEthHidStatusChecker` / `LedgerTrxHidStatusChecker` | 轮询设备状态。 |

WebHID 仅适用于浏览器。硬件钱包流程仅在暴露 `navigator.hid` 的环境中启用。

---

<a id="anonymous-analytics-module"></a>

## 匿名分析模块

`userStatistics` 模块实现了 **不具识别性的** 产品遥测：

- **绝不** 发送钱包地址，而是在设备本地将钱包地址映射为随机 UUID。
- **绝不** 发送原始交易金额，而是在本地将金额划入九级对数直方图（`0_1`、`1_10`、……、`10m_infinite`）。
- 上传前，记录会在本地按照 `(uid, actionType, tokenAddress, day)` 合并。
- 通过 `checkIsNeedReportChain()` 将报告范围限制在主网；测试网和自定义 RPC 的活动不会被报告。
- 默认对传输中的负载进行加密。

接入方通过实现 `ExternalDependencies` 接口并调用入口方法来连接此模块：

```ts
import {
  getAndUpdateAddressAssetPrecipitation,
  getAndUpdateTransactionRecord,
  checkAndReportXY,
  ExternalDependencies,
} from '@tronlink/core';

const deps: ExternalDependencies = {
  getOrCreateUuid,
  saveAssetPrecipitation,  loadAssetPrecipitation,
  setTransactionRecord,    loadTransactionRecords,
  getAllNeedReportAssetPrecipitation,
  getAllNeedReportTransactionRecords,
  checkIsNeedReportChain,
  getSystemConfig,         updateSystemConfig,
  getBalanceInfo,
  sendStatistics,
  getAddressType,
  // ...
};

await getAndUpdateAddressAssetPrecipitation(address, nodeId, deps);
await getAndUpdateTransactionRecord(txMeta, deps);
await checkAndReportXY(deps);  // batched, encrypted upload
```

隐私保障、威胁模型及准确的传输负载格式在 [`PRIVACY.md`](./PRIVACY.md) 中单独记录。审计人员应从该文档开始阅读。

---

<a id="project-structure"></a>

## 工程目录结构

```
tronlink-extension-core/
├── src/
│   ├── base_wallet/         # Mnemonic, BIP-32/39/44, common helpers
│   ├── evm_wallet/          # EVM signing, Ledger ETH integration
│   ├── tron_wallet/         # TRON signing, Ledger TRX integration
│   ├── userStatistics/      # Privacy-preserving analytics
│   │   ├── addressUuidMap.ts       # Local-only address ↔ UUID
│   │   ├── userStatistics.ts       # Bucketing & record building
│   │   ├── report.ts               # Encrypted batch upload
│   │   ├── transactionRecord.ts    # Tx record schema
│   │   ├── assetPrecipitation.ts   # Daily asset snapshot schema
│   │   ├── actionType.ts           # Tracked action enums
│   │   ├── constants.ts            # Chains, contract types, tokens
│   │   ├── indexedDB/              # On-device persistence
│   │   ├── types.ts
│   │   └── index.ts
│   ├── utils/               # httpProxy and shared helpers
│   ├── tests/               # Jest unit tests
│   └── index.ts             # Package entry
├── demo/                    # Runnable usage examples
├── dist/                    # Built artifacts (commonjs, esm)
├── webpack.config.js
├── babel.config.js
├── tsconfig*.json
└── package.json
```

---

<a id="build--development"></a>

## 构建与开发

克隆仓库并安装依赖：

```bash
git clone https://github.com/TronLink/tronlink-extension-core.git
cd tronlink-extension-core
pnpm install
```

可用脚本：

| 脚本 | 说明 |
| --- | --- |
| `pnpm build` | 清理旧产物，通过 webpack 和 `tsc` 同时构建 CJS 与 ESM。 |
| `pnpm build:dev` | 开发模式构建。 |
| `pnpm start` | 启动 Webpack 开发服务器，用于仓库内示例的开发迭代。 |
| `pnpm test` | 运行 Jest 测试套件及覆盖率检查。 |
| `pnpm clean` | 移除 `dist/`。 |

源码使用 Prettier 格式化，并在 TypeScript 严格模式下执行类型检查。提交 Pull Request（PR）前，请运行 `pnpm test`。

---

<a id="testing"></a>

## 测试

测试位于 `src/tests/`，通过使用 `ts-jest` 的 Jest 运行：

```bash
pnpm test
```

覆盖率报告默认输出至 `coverage/`。主网代码路径基于固定测试样本进行验证，不涉及真实 RPC 或真实密钥。

---

<a id="package-verification-gpg"></a>

## 软件包验证（GPG）

发布到 npm 的发行版 tarball 均经过签名。若要验证下载的软件包，请导入构建公钥并检查签名：

```
pub:  7B910EA80207596075E6D7BA5D34F7A6550473BA
uid:  build_tronlink <build@tronlink.org>
```

```bash
gpg --recv-keys 7B910EA80207596075E6D7BA5D34F7A6550473BA
gpg --verify <package>.tgz.asc <package>.tgz
```

签名验证失败应被视为安全事件，请不要安装该软件包。

---

<a id="versioning--releases"></a>

## 版本与发布

本项目遵循 [语义化版本控制（Semantic Versioning）](https://semver.org/)。`src/index.ts` 中公共 API 的破坏性变更通过主版本号体现。发布历史可在 [GitHub Releases 页面](https://github.com/TronLink/tronlink-extension-core/releases) 查看。

---

<a id="privacy"></a>

## 隐私

TronLink 浏览器扩展避免收集设备本地钱包地址的技术机制在本软件包中实现，并记录于 [`PRIVACY.md`](./PRIVACY.md)。

该文档中的每项声明都与 `src/userStatistics/` 中的具体文件对应。我们欢迎独立审计。

---

<a id="license"></a>

## 许可证

本项目采用 [Apache License, Version 2.0](./LICENSE) 许可协议。

```
Copyright (c) TronLink contributors
```
