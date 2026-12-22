# SyncNode V4.1 RC2 验证报告

验证日期为 2026-11-29（Asia/Shanghai）。环境为 Windows、Node.js 22.13.1、Chrome。

## 本地测试与构建

- **RC2 与相邻集成测试通过，36/36。** 覆盖 Mainnet/Nile 会话隔离、配对权限校验、二维码格式、会话恢复、钱包资格隔离、精度解析、Nile Owner 挑战接口、并发签名和广播拦截、回执审计去重。Chrome 使用测试夹具验证连接后自动进入钱包、显示余额和权限、刷新恢复和断开。
- **V2.4 全量 63/64。** 原有 Safari PWA 测试断言旧的 Service Worker 缓存版本。修改前和修改后均复现同一失败。
- **V2.5 全量 122/124。** `explicit-migration-browser.test.mjs` 与 `key-import-http.test.mjs` 的两个原有浏览器用例等待 TronLink 的 Owner 登录状态超时。修改前已复现。修改前汇总为 118/120。
- **构建通过。** 已执行 `npm run walletconnect:bundle`，生成约 2.7 MiB 的现有官方适配器浏览器包。RC2 页面使用原生静态模块。新增服务及浏览器模块通过 Node 语法检查。
- **Windows 安装与回滚。** 按 SHA-256 比对源码、安装覆盖层、再次安装、校验备份、还原基线及校验冲突保护，使用隔离的 Windows 文件副本执行。

## 真实联网探测

- **WalletConnect Relay 通过提议阶段。** 实际 SignClient 返回 `wc:…@2?…` 配对 URI，随后关闭测试配对。真实 URI 与配对能力未写入报告。
- **Nile 只读通过。** 使用一个公开地址探测 TRX、USDT、账户交易列表、TRC20 列表与账户权限接口。列表可用表示实际查询返回成功，余额和记录可由账户状态决定。
- **Mainnet 只读部分通过。** Mainnet RPC 返回账户权限结果。未配置 API Key 的公开 TronGrid 对此次余额查询返回 HTTP 429，账户和 TRC20 历史探测未返回可用列表。用部署方配置重测余额与历史后再验收。

## 待真机 / 测试网 / 部署验收

- 手机 TronLink 扫描 RC2 二维码，批准实际 Mainnet 或 Nile 会话，核对地址、网络、恢复和断开。其他兼容钱包需逐款核对。
- 在 Nile 用持有人测试账户分别完成 TRX 和 USDT 签名。记录真实交易 ID、合约执行结果、固化区块和 USDT Transfer 事件。Mainnet 广播也未执行。
- 在目标 Windows 主机用实际 Reown 项目、V2.4 设备绑定、V2.5 服务和共用账本完成 Owner 挑战、跨服务会话证据与现有 DeviceApproval 工作流验收。
- 有条件上线前补齐真实签名和回执证据。夹具测试记录与真实链上证据分别查验。
