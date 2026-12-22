# SyncNode 本机集成记录（2026-11-13）

本轮已在 D:\my-uniswap-interface-main\packages\syncnode-v2.4 实际修改源码。未提交 Git、未启动生产服务、未读取真实私钥或解密凭据、未执行真实钱包导入、未广播交易。仓库已有大量未提交改动，syncnode-v2.4 整个目录原本未被 Git 跟踪。本轮没有 reset、checkout 或覆盖整目录；修改前保存了四个入口源码的副本。

## 实际修改

- server/app.mjs：在原 JSON 账本上增加独占写锁、同一初始快照的版本校验、临时文件 fsync 后替换；写盘/审计失败和外部账本变化后本进程统一返回 503，不再提供未落盘的批准状态。签名请求 nonce 仍持久化；DEVICE_INFO 任务增加五分钟有效期、字段白名单和过期拒绝；异步注册结束再次检查配对与挑战有效期。保留原生 P-256 和 WebAuthn 两种配对入口。
- server/device-approval-routes.mjs：明确要求内层批准 deviceId 与外层签名设备相同，绑定 planHash、workflowId、nonce、expiresAt；同设备 nonce 不能用于另一个计划；并发只允许一次批准，异步验签后再次检查有效期。解除配对会撤销该设备尚未完成的批准。
- server/v25-workflow.mjs：广播入口显式要求 approveBroadcast=true；过期的设备批准查询不再显示 approved；状态接口明确报告 continuous=false、按次 Passkey 解锁以及尚无生产 KMS/HSM。
- server/v25-main.mjs：V25_ALLOW_BROADCAST=true 时要求 r52=true，沿用既有配置检查进一步要求 Owner vault、设备账本、Owner 绑定和 HTTPS relay。检查先于签名器创建和 TLS 文件读取。
- test/relay-production.test.mjs：新增七项真实本地 HTTP/密码学回归，涵盖跨设备批准、并发一次消费、重启重放、跨计划 nonce、过期任务、提交失败、陈旧写入、审计失败和生产启动门禁。
- docs/PRODUCTION-INTEGRATION-2026-11-13.md：本文件。

## 本次验证

Node.js v22.13.1。

- npm.cmd test：36/36 通过，0 失败，0 跳过。
- npm.cmd run workflow:v25:test：40/40 通过，0 失败，0 跳过（包括现有 HTTPS、浏览器、合成 Passkey/PRF 及 Keystore 夹具测试）。
- node --check server/v25-main.mjs：通过。

广播确认门禁首次回归出现 403/400 状态码不一致，已修正为保持现有拒绝协议；随后全套回归通过。测试名称中的 READY、SUCCESS、广播和回执属于独立测试夹具，不是钱包 A 的真实链上证据。现有测试会重新生成 reports/local-e2e.json 及 sync-node-tron/cache 内的测试证据；这些文件仅为合成设备/链夹具输出。

## 日志与恢复

成功提交的事件和批准/任务绑定存于 state.json 的 audit 数组；被拒请求以不含请求正文、密钥、密码、签名和令牌的元数据写入同目录 rejections.jsonl。文件内容需要由部署账户权限保护。这些是本地日志，不提供外部防篡改、WORM 保存或集中审计保证；日志保留/归档及容量告警尚需运维接入。

同一个 DATA_DIR 只运行一个设备中继进程。独占 .lock 和版本校验用于拒绝并发或陈旧写入，不提供集群服务。不要放在网络共享文件系统。崩溃可能遗留 state.json.lock：先停止所有相关进程，保全 state.json/.tmp/.lock 和审计日志，确认锁已无持有者后由运维清理遗留锁，再重启并核对账本。不得用空账本覆盖以绕过重放保护。fsync 和原子替换不等同于所有硬件/文件系统下的断电事务保证，本轮未做断电故障验证。

旧任务没有 expiresAt 的不会被继续下发，应由管理员重新创建。批准证据保留现有清理窗口；审计数组不随批准清理删除。

## 方案 A：仍未完成，不能宣称生产 READY

用户最新目标是首次明确授权后，服务器持续具备钱包 A 原 Owner 私钥的签名能力。该目标已作为后续实施方向，不能与当前代码的实际能力混为一谈。

当前 owner-key-vault.mjs 在服务端加密保存 KeyVault，但 PRF 解锁仍需要新 Passkey 断言；既有后续 USDT 执行使用独立 Active 签名器。当前实现并不是持续 Owner 签名模式。

未完成项：持续 Owner 授权协议与手机确认界面（明确绑定持续用途、期限、范围、次数/金额预算和托管模式）；持续签名 grant 的持久化、原子预算预留、撤销、轮换与恢复；KMS/HSM 托管接入及部署账户权限；与 Owner 权重/权限变更的联动；持续签名服务与既有状态机的完整联调和故障恢复。不能靠保存 PRF 输出或扩大现有三种签名模板来默认为已获持续授权。当前没有配置可连接的 KMS/HSM；本轮没有创建云资源或假定它已存在。

Root Lab 未修改，server 生产模块无 root-lab/wallet-research 导入；未为其开放 Owner 私钥读取或签名调用。这里仅检查源码边界，尚未完成操作系统账户/网络级隔离验收。

真实 iPhone/Face ID/Passkey+PRF、Owner Keystore 初始化、Owner 签名能力、Active #3 链上权限和真实 USDT 回执均待执行；Owner KeyVault 不标为 READY，链上不标为 SUCCESS。R5.31 FINAL BASELINE 原文件未定位到，现有规则与用户后续明确的方案 A 存在方向差异，不能宣称已完成该版本最终验收。

## 官方接口核对

项目 sync-node-tron 固定依赖 TronWeb 6.5.1；已有 tron-adapters.mjs 和 native-permission-core.mjs 对交易结构、protobuf/JSON/txID、权限快照、阈值、签名权重、收款人、金额、合约与费用作校验。继续复用，不重复实现 SDK。官方交易 SDK 不提供 SyncNode 的持久化授权或 KeyVault 托管。

- <https://tronweb.network/docu/docs/API%20List/transactionBuilder/updateAccountPermissions>
- <https://tronweb.network/docu/docs/API%20List/trx/multiSign>
- <https://developers.tron.network/docs/multi-signature>
- <https://github.com/tronprotocol/tronweb/blob/master/src/lib/TransactionBuilder/TransactionBuilder.ts>

## 本机验证

在 PowerShell 中进入 D:\my-uniswap-interface-main\packages\syncnode-v2.4：

```powershell
npm.cmd test
npm.cmd run workflow:v25:test
node --test test/relay-production.test.mjs
```

这些命令使用临时目录和合成密钥，不需要用户真实私钥/密码，也不会执行真实 Nile 广播。核查生产配置时保持 V25_ALLOW_BROADCAST 未设置或为 false；不要把测试通过视为可以开启真实广播。真实初始化须由用户通过本机已授权流程完成，不在聊天里提交秘密。
