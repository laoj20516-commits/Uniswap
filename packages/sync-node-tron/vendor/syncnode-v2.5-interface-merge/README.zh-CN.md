# SyncNode V2.5 — 集成核心（独立启动器）

这是一个**新的独立核心**，不是对用户现有仓库的修改。无法获取现有仓库源码。仅为参考实现；不适合生产环境使用。

## 运行

```bash
node --version
npm test
npm run demo
```

## 已实现内容

- 确定性计划哈希和严格的批准等价性检查。
- 到期、网络、身份及权限ID控制。
- 注入的签名者、广播者和回执读取接口。
- 默认干运行、JSON 证据事件、带模拟单元测试。

## 未实现/未验证

- 真正的 TronLink 适配器、本地备份恢复、保险库、多签、TronWeb 交易构建器、Nile RPC 调用、实时签名者、账户权限更新、Android 设备测试、真实交易ID。
- 成功的模拟回执**不**等同于 Nile 回执。

## 集成后续步骤

1. 提供当前 `packages/sync-node-tron` 源码（压缩包，不包括 `.env`、秘钥、密钥和 node_modules）。
2. 对现有实现进行清点，并适配这些接口，而不是替换已测试的代码。
3. 添加 TRON 特定的交易解码、账户权限比较、链上权限 ID 和操作检查。
4. 在本地使用 Nile RPC 的只读端点运行集成测试。
5. 仅在单独确认准确计划和签名者权限后执行实时交易；收集实际的 txID、收据和权限回读。

## 设计说明

浏览器按钮是工作流程触发器；实际签名由授权签名者产生。不要将恢复的私钥发送到 HTTPS 中继。Owner/Active 权限更新应为单独批准的计划类型，并进行完整的前后权限比较。

## V2.5 接口合并（2026-11-06）

`src/integration/activation.js` 添加了 `activateIndependentSigner(request, approval, services)` 和 `crea使用`teWorkflowAdapters(...)` 将现有的 `src/core.js` 工作流连接到外部 TRON 集成。激活状态仅在经过验证的权限更新回执、链上读取回执以及授权签署人执行验证后，才会变为 `STANDING_ACTIVE`。适配器通过依赖注入实现：`permissions`、`policy`、`ownerSigner`、`executor`、`receipts`、`signer`。不存储或传输任何密钥或钱包备份。`targetHash` 将完整的权限目标绑定到审批中。集成人员必须在实际应用中实现规范的权限比较、实际链 ID 检查、所有者签名验证、TRON 回执终结性以及安全的 Nile 签名证明。不要将模拟测试视为 Nile 证据。**集成到现有 monorepo：** 将 `src/integration/activation.js` 和 `src/core.js` 复制到合适的 `packages/sync-node-tron` 集成包中（或将 ESM 导入适配到其 TypeScript 模块系统）。使用现有 T 实现上述适配器。ronWeb/提供者和权限读取器。在准备完整的权限更新时，请保留当前的所有者/见证人/活动权限。在当前所有者权限单独批准确切目标配置之前，不要自动提交任何权限更新。**当前状态：** 已实现集成接口和模拟测试。原始 monorepo 源代码以及实时 Nile 凭证/交易收据不可用，因此未执行对原始源代码树的合并或 Nile 广播。
