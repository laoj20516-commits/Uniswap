# SyncNode V2.4 + V2.5 R5.59 中文实施与验收手册

## 1. 目标和边界

目标：iPhone HTTPS 查看并批准不可篡改的计划 → Face ID/Passkey → DeviceApproval → 首次用户明确提供加密 V3 Keystore → 本地 Owner KeyVault → Owner 权限更新 → Nile Active #3 → Independent Signer S 在策略内发起 TRC20 USDT → SUCCESS + JSON 审计。首次初始化成功后无需反复导入备份。

**本 ZIP 是可以运行的只读集成起点，不是上述流程已完成的证据。** 未取得 R5.58 实际源码；没有任何真实签名、广播、KeyVault 初始化或链上 SUCCESS。

## 2. 安装与启动

安装 Node.js 22+。执行 `npm install`、`npm test`、`npm start`；浏览器访问 `http://127.0.0.1:8786/api/status`。另一个终端运行 `npm run nile:read` 查询目标账户权限。只读节点默认 `https://nile.trongrid.io`，可设置 `NILE_URL`。不要将真实钱包密钥写入源码、环境变量或聊天。

## 3. 源码结构

`src/core.mjs`：规范化计划、SHA-256 planHash、31 位图、策略校验；`src/nile.mjs`：TronWeb 只读权限查询；`src/server.mjs`：只读状态 API；`test/core.test.mjs`：测试。

## 4. 原仓库合并工作单

1. 获取 R5.58 原仓库（含 `packages/syncnode-v2.4`、`packages/sync-node-tron`、iOS 源码）；先备份并记录 Git SHA。
2. 将 V2.4 配对与已注册设备的 WebAuthn 验签连接到 V2.5 workflow；必须绑定 origin/RP ID、credential、owner、planHash、nonce、到期时间及一次性消费。
3. iPhone HTTPS 页面显示完整计划（包括 Owner、全部 Active、Signer S、USDT 合约/收款人/金额/有效期）；签名前后核对同一计划哈希；拒绝、过期、重放全部 fail closed。
4. 首次迁移仅接受用户明确提供的加密 V3 Keystore，通过本地受控流程验证 KDF/MAC、派生地址与目标 A 一致，并验证 Owner 授权能力；加密保存于本地 Owner KeyVault，记录审计，不输出私钥。
5. 读取 Nile 当前 Owner、Active、Witness；构造 AccountPermissionUpdate 时必须保留全部已有权限配置，仅按已批准计划追加 Active #3。验证真实链上分配的 ID，不能只依赖本地假定。权限变更交易由有效 Owner 权限签名。
6. Active #3 仅允许 ContractType 31 (TriggerSmartContract)。注意该权限位图**不能**限制具体 USDT 合约或收款人；必须在签名前解码并核验交易原始数据、合约地址、函数选择器、收款人、金额、次数/累计限额、nonce、时间窗口及 Permission_id。
7. 仅在明确开启的 Nile 测试执行配置下进行广播。核验广播结果、交易执行 SUCCESS、事件日志中的 USDT Transfer、账户权限回读、Signer S 权重和审计链。失败时拒绝后续步骤，不能伪造 SUCCESS。
8. 真机验收：设备拒绝、解绑、challenge 重放、计划篡改、Keystore 错误密码/非 A 地址、过期授权、签名器无权限、合约不匹配、超额交易、节点失败、交易失败回执；全部留下可验证 JSON 证据。

## 5. 正式验收证据

建议 JSON 包含：`version`, `runId`, `network`, `ownerAddress`, `planHash`, `deviceCredentialIdHash`, `approvalVerifiedAt`, `ownerVaultInitialized`, `ownerAddressVerified`, `permissionUpdateTxId`, `permissionUpdateReceipt`, `permissionReadback`, `active3Signer`, `usdtContract`, `transferTxId`, `transferReceipt`, `transferEvent`, `policyChecks`, `completedAt`。不得记录明文密钥、备份密码、PRF 原始输出。

## 6. 官方参考

- TRON 账户权限管理：<https://developers.tron.network/docs/multi-signature>
- TRON 多签示例：<https://developers.tron.network/docs/multi-signature-example-process-flow>
- TronWeb GitHub：<https://github.com/tronprotocol/tronweb>

重要：TRON 权限更新为全量替换；合约类型 31 为通用智能合约调用，不能靠链上位图单独限制 USDT 收款人。生产权限更新必须先做独立测试钱包演练并取得用户对准确计划的明确授权。
