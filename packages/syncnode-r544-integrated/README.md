# SyncNode R5.44 Integration — 可运行源码与接入边界

此交付是**独立可运行的集成基础工程**，不是 Windows 四仓库的完整合并版本，也不是 iCTRL 真机实现。没有假设未知 iCTRL 私有协议、没有自动导出助记词/私钥、没有真实交易广播。

## 运行

Node.js 20+：`npm install`，`npm test`，`npm run demo`。

`src/core.mjs`：授权连续验证、迁移完成状态、单进程防重复、默认拒绝广播。
`src/nile.mjs`：TronWeb Nile 只读接口及未签名交易构建。
`src/iphone.mjs`：真机控制器适配接口，需接入经过验证的 iCTRL/Appium 能力。
`src/relay.mjs`：只绑定 127.0.0.1 的示例任务接口；不可直接公网暴露。

## 集成入口

1. `packages/syncnode-security-lab`：以真实 WebAuthn/DeviceApproval 验签结果填充 `deviceProofVerified`；不能接受客户端自行声称 true。
2. `packages/syncnode-v2.4`：迁移完成状态必须由 V3 MAC、地址 A、Owner 签名和 Vault 加密读回的服务器验收证据生成；不能直接相信前端状态。
3. `packages/sync-node-tron`：签名前调用 `requireAuthorization` 和 `requireMigration`；实际生产防重复须替换为事务性持久账本。
4. `packages/sync-node-nile-orchestrator`：接入已有签名器、交易重解析、权限校验、链上回执和审计；广播默认禁用。
5. iPhone：Safari PWA 发起任务；HTTPS Relay 传递任务；由已安装、已授权且可验证的真机控制器执行导航；官方钱包确认由持有人完成。

详见 `docs/实施与验收.md`。

本仓正式基线摘要：`packages/syncnode-v2.4/automation/r535/docs/R5.44-INTEGRATION-BASELINE.zh.md`。  
真机 NAV_ONLY 优先工作见 R5.45：`…/R5.45-STATUS-BASELINE.zh.md`。
