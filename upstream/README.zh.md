# SyncNode R5.65 — Native Wallet Protocol Integration

六个目录都是从官方 GitHub 克隆的独立工作树。`r565-lock.json` 保存远端 URL、发布标签、完整提交 SHA、包清单及锁文件的 Git blob SHA。上层仓库只跟踪版本清单和说明，避免把独立 Git 仓库误暂存为 gitlink。

## 依赖对应关系

- TRON Wallet Adapter `v1.3.4` 中的 WalletConnect Adapter `3.1.0` 精确依赖 WalletConnect TRON `4.0.3`。
- WalletConnect TRON `4.0.3` 精确依赖 AppKit `1.8.20`，以及 WalletConnect SignClient、Universal Provider 和 Utils `2.23.9`。AppKit 自身锁定 Universal Provider `2.23.7`，该版本又锁定 SignClient `2.23.7`。SDK 源码仓库检出 `2.23.9` 的 SignClient 标签，并保留 `2.23.7` 的标签供审阅。两条依赖链按各自上游的锁定版本解析。
- TronWeb 源码固定在 `v6.5.1`，对应 `sync-node-tron`；V2.4 的现有依赖为 `6.5.2`。Wallet CLI 的 TypeScript 发布版 `4.16.0` 对应 `wallet-cli-4.16.0`，用于独立辅助验证。

## SyncNode 接入边界

V2.5 浏览器构建入口从官方 WalletConnect Adapter 导入 `WalletConnectAdapter`。服务端配对模块使用官方 `SignClient`。上游组件负责钱包选择、连接界面、协议通信和签名请求；SyncNode 负责 Owner 与 Nile 校验、V2.4 设备会话同步和 V2.5 业务流程。克隆用于版本追溯及源码审阅，现有运行入口继续使用包管理器锁定的官方依赖。

复核每个工作树可执行 `git remote -v`、`git describe --tags --always` 和 `git rev-parse HEAD`，再与版本清单比对。依赖清单与本地配置检查和自动化回归已完成。实体钱包的二维码、唤起、签名与会话恢复仍待实测。
