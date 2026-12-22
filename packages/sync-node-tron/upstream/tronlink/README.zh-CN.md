# TronLink GitHub 开源完整性复核（2026-11-17）

**组织：** [github.com/TronLink](https://github.com/TronLink) — **20** 个公开仓库（含 archived / fork）。

**官方发布版本频道** [`tronlink-version/version.json`](https://github.com/TronLink/tronlink-version/blob/main/version.json)（同日核验）：

| 端 | 生产版本 | 日期 |
| --- | --- | --- |
| Chrome / Edge | **v4.11.2** | 2026-10 |
| Android | **v4.23.0** | 2026-11-03 |
| iOS | **v4.23.0** | 2026-11-10 |

## 结论

| 问题 | 答案 |
| --- | --- |
| GitHub 是否有与商店一致的**完整生产客户端**源码？ | **没有** |
| 是否有可审计的**钱包核心引擎**完整开源？ | **有**（三端 `*-core`） |
| 历史完整扩展仓库是否等于当前 4.11.2？ | **否**（`tronlink-extension` 停在旧代，Release 停在 2018 `v1.1.2`） |
| Android/iOS 完整 App 工程？ | **官方组织下不存在**；第三方同名仓**不可**当生产源 |

## 分类清单（TronLink 组织）

### A. 钱包核心（完整开源库 · 非商店壳）

| 仓库 | 角色 | 许可 | 最近推送 | 本地浅克隆 |
| --- | --- | --- | --- | --- |
| [tronlink-extension-core](https://github.com/TronLink/tronlink-extension-core) | `@tronlink/core` 扩展引擎 | Apache-2.0 | 2026-11-16 · release **1.1.4** | ✅ |
| [tronlink-android-core](https://github.com/TronLink/tronlink-android-core) | Android Core AAR（创建/地址/签名） | Apache-2.0 | 2026-11-16 · tag **1.0.14** | ✅ |
| [tronlink-iOS-core](https://github.com/TronLink/tronlink-iOS-core) | iOS Core Pod | Apache-2.0 | 2026-11-16 · tag **2.0.0** | ✅ |

README 自述均为 **core module**，供官方客户端嵌入；**不是**完整 UI App。

### B. 历史「完整扩展」源码（≠ 当前生产包）

| 仓库 | 说明 |
| --- | --- |
| [tronlink-extension](https://github.com/TronLink/tronlink-extension) | **TL01 完整前端已克隆** → [`tronlink-extension/`](./tronlink-extension/) · 分支 `lab/frontend-ui`←`feature/v3.2.7` · 版本 **3.2.7** / MV2 · **≠** 商店 4.11.2 · **tronlink.org 官网源码未开源** · 见 [`TL01-FRONTEND-SOURCE.zh-CN.md`](./TL01-FRONTEND-SOURCE.zh-CN.md) / [`TL01-CLONE-STATUS.json`](./TL01-CLONE-STATUS.json) |
| [tronwallet-adapter](https://github.com/tronweb3/tronwallet-adapter) | **U02 已浅克隆** → [`tronwallet-adapter/`](./tronwallet-adapter/) · DApp Connect UI |

**上游完整对齐基线 v1.0（42 项）：** [`OFFICIAL-UPSTREAM-INTEGRATION-v1.0.zh-CN.md`](./OFFICIAL-UPSTREAM-INTEGRATION-v1.0.zh-CN.md) / [`OFFICIAL-UPSTREAM-INTEGRATION-v1.0.json`](./OFFICIAL-UPSTREAM-INTEGRATION-v1.0.json) · `SOURCE_INTEGRATION_COMPLETE=false` · `FINAL_RELEASE=BLOCKED`

### C. 配套开源（SDK / 工具 / 文档 · 非钱包客户端）

| 仓库 | 用途 |
| --- | --- |
| docs | 开发者文档 |
| tronlink-version | 各端版本 JSON |
| tronlink-sig-verify | Android 包完整性说明 |
| tron-wallet-keystore / secp256k1 / abi / web3swift | 密码学 / ABI 组件 |
| tronlink-cli / mcp-* / tronlink-skills / tronlink-mcp-core | CLI / MCP / Agent |
| tronlink-gasfree-sdk-* | GasFree SDK（archived） |
| assets | fork · archived |

### D. 明确不存在 / 不可用

- `TronLink/tronlink-android`（完整 App）— **无**
- `TronLink/tronlink-ios`（完整 App）— **无**
- `Tron-Link/Tronlink-Android` 等**非**官方组织、久未更新的第三方仓 — **禁止**当作生产源

## SyncNode 独立钱包扩展前端（新增）

| 路径 | 说明 |
| --- | --- |
| [`tronlink-org-lab/`](./tronlink-org-lab/) | **tronlink.org 风格落地 + 登录页**（Lab 镜像；非官方站）· `npm start` → <http://localhost:4174> |
| [`syncnode-wallet-extension/`](./syncnode-wallet-extension/) | SyncNode 自有 MV3 扩展（WXT）；默认 Mock；对接 TL02 |
| [`tronlink-extension-core/SYNCNODE-INTEGRATION.zh-CN.md`](./tronlink-extension-core/SYNCNODE-INTEGRATION.zh-CN.md) | core 侧集成说明（不改上游语义） |

TL01 公开扩展 UI **≠** 商店 4.11.2；本扩展**不**替代真实签名授权。`FINAL_RELEASE=BLOCKED`。

## SyncNode 接入（`packages/sync-node-tron`）

仅 **Node 侧**接入 `tronlink-extension-core`（`@tronlink/core` → `file:./upstream/tronlink/tronlink-extension-core`）。Android / iOS core **只克隆对照，不加载进 Node**。浏览器扩展 UI 见上方 `syncnode-wallet-extension`。

| 项 | 状态 | 说明 |
| --- | --- | --- |
| P0 SignPort | ✅ | `scripts/tronlink-core/sign-port.mjs`：策略/模板通过后用 `TronWallet` 签名；digest=`txID` |
| P1 本地依赖 | ✅ | `package.json` `file:` + 上游 `pnpm build` |
| P2 Ledger / EVM | ⛔ 产品门关闭 | stub + `product-gates`；默认不启用 |
| P3 userStatistics | ✅ | 双门：`SYNCNODE_TRONLINK_STATS=1` **且** 显式同意；默认 **本地文件**、`scope=local_only` |
| 解密 / KeyVault / DeviceApproval | ❌ 不进 core | 仍走 SyncNode 冻结的三条解密与 Owner 路径 |
| 双 CLI 完整落地 | ✅ 在 **syncnode-v2.4** | 见下节 |

### 双 CLI 使用落地（`packages/syncnode-v2.4`）

包内依赖已装；本地 `node_modules/.bin` 存在时 **自动启用**（`V25_WALLET_CLI=0` / `V25_TRONLINK_CLI=0` 可强制关）。

| CLI | 包 | 用途 | HTTP |
| --- | --- | --- | --- |
| Wallet CLI | `@tron-walletcli/wallet-cli` | 权限/账户查询、dry-run | `GET/POST /api/r536/wallet-cli*` |
| TronLink CLI | `@tronlink/tronlink-cli` | 只读余额；弹扩展批签（trx/trc20） | `GET/POST /api/r536/tronlink-cli*` |

```powershell
cd packages/syncnode-v2.4
npm install
npm run cli:probe
# 重启 workflow:v25 后：
# GET  https://127.0.0.1:8785/api/r536/wallet-cli
# POST https://127.0.0.1:8785/api/r536/wallet-cli/permission-show  {"address":"T..."}
# GET  https://127.0.0.1:8785/api/r536/tronlink-cli
# POST https://127.0.0.1:8785/api/r536/tronlink-cli/sign  {"confirmExtensionSign":true,"type":"trx","toAddress":"T...","amount":"1", ...DeviceApproval}
```

不替代 KeyVault / SignPort / DeviceApproval。

### userStatistics 默认同意

- 默认链：**`tron`**（伞盖覆盖 `nile` / `mainnet` / `shasta`），**不是**仅 Nile。
- 收窄示例：`--chains nile` 或 `SYNCNODE_TRONLINK_STATS_CHAINS=nile`。
- 写同意：`npm run tron:stats:consent`（等价 `stats-cli.mjs consent --scope local_only --chains tron`）。
- 落盘：`.local/tronlink-user-statistics/`（已 gitignore）；上报需另开 `local_and_report` + `SYNCNODE_TRONLINK_STATS_REPORT_URL`。

接线入口：`scripts/tronlink-core/`；挂钩点：agent / vault / adapters / local-wallet-signer。测试：`npm run tron:test:tronlink-core`。

## 与冻结基线

- 生产 Android 包：仍仅 **Google Play → adb → `tronlink-apk/`**。
- Nile 能力证据 4.11.2：来自本机扩展探测，不是 GitHub 克隆产物；**与** stats 默认同意链 `tron` **无关**（部署/广播验收仍可只跑 Nile）。
- 本目录克隆的是 **官方 core**，用于对照引擎与 Node 签名/统计，**不**替代商店客户端。

## 已克隆 HEAD

| 目录 | HEAD |
| --- | --- |
| `tronlink-extension-core` | `a42848750d9063bc281fabf0434533c879a5102b`（release **1.1.4**） |
| `tronlink-android-core` | `4756081229ab0f131f83bab1df8d6a90bcdef939` |
| `tronlink-iOS-core` | `9b8e31f185c26c85cc65b4a339a995b7a991aa8a` |
