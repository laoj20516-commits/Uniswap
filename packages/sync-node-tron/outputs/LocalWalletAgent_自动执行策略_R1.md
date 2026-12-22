# Local Wallet Agent — 自动执行策略 R1

日期：2026-11-01。范围：TRON Nile USDT。默认关闭；本次未为任何真实钱包启用，未部署合约、未认证真实凭据、未广播交易。

## 已实现

本机解锁并取得有效链上授权后，用户在代理页面明确配置一个自动签名策略。该策略免除范围内的逐笔签名确认，不能代替 Windows Hello 本人验证，不能创建、修改或撤销链上 grant。

每个钱包当前只允许一份自动策略，包含：原地址 A、Nile USDT、精确网站 origin、固定非零收款人、单笔上限、累计签名上限、最多笔数、每笔费用上限、失效时间。最多有效24小时，最多1000笔；费用最多100 TRX/笔，但界面默认10 TRX/笔。界面默认单笔1 USDT、累计1 USDT、最多1笔、1小时，必须手动勾选并再次确认才保存。

自动策略固定 Registry 地址、代码哈希、控制者、agentId 和 grantId 的指纹。链上策略缺失、损坏、变更、撤销、过期或查询失败都拒绝自动签名。累计限额是本机策略额外施加的约束，不是 Registry 合约新增的链上累计额度。

## 使用步骤

1. 使用当前项目中的代理源码启动服务。旧的 Windows 便携 R1 包没有本次能力；本交付为当前项目的增量源码，不应将它描述为已更新的便携包。
2. 为目标 A 完成密码核对和 DPAPI 配置，固定强制链上授权策略。Registry 必须已有有效绑定和 grant；无授权时不能启用自动签名。本次未代办链上绑定或 grant。
3. 在本机页面“自动执行策略”填写网站来源、固定收款人及各项限额。金额使用最小单位：1000000 = 1 USDT；费用1000000 SUN = 1 TRX。
4. 勾选授权，核对第二次确认框。重新配置会重置本次策略额度，等同另一次明确授权；旧交易 txID 的去重记录保留。
5. 网站通过现有 SDK 连接并获得连接授权，使用 `autoSignTransfer` 请求。普通 `signTransfer` 仍要求逐笔确认。
6. 查看策略与用量，或点“立即暂停”。手动锁定、rpc lock、禁用自动解锁、页面“锁定并停止”也会持久暂停自动策略。密码或 DPAPI 再解锁不会恢复自动策略，须在本机重新配置并确认。

```js
const result = await wallet.request('autoSignTransfer', {
  owner: '目标原账户的 Base58 地址',
  transaction: unsignedNileUsdtTransaction,
})
// result: { signedTransaction, txID, network:'Nile', automatic:true,
//           broadcast:false, policyId }
// 本机代理不会发送交易；获准网站可广播这一份签名交易。
```

网站连接仍有独立有效期（当前10分钟）。连接关闭、到期或被撤销后，网站须重新连接；自动策略本身不绕过网站连接授权。没有增加定时任务、后台交易生成器或自动广播接口。

## 签名与持久账本

代理从真实交易 JSON/protobuf 解码收款人、代币、金额与费用，不信任外部显示字段。沿用 Nile 网络、原账户权限、引用区块、到期时间及 txID 校验。

链上逐笔检查通过后，SQLite `BEGIN IMMEDIATE` 事务在私钥使用前持久预留金额和笔数。FULL synchronous、唯一 txID、原子计数防止并发或重启清零。账本位于该钱包 keys 目录的 `agent-execution.sqlite`，采用现有 Windows ACL 保护目录与文件，默认 DELETE journal 模式，不写明文密码/密钥/签名内容。

预留后失败、超时、进程中断或结果未知，一律不退额度、不自动重签。重启仍保留；同 txID 不再次签名，即使明确重配策略。更换新 txID 仍受累计额及笔数约束。审计状态为 RESERVED、SIGNED、FAILED_OR_UNKNOWN；SIGNED 仅表示本机产生签名，不表示广播或链上成功。

签名前、签名后返回前均检查链上授权及当前策略；期间暂停、撤销或锁定，不返回签名。已经返回给网站的签名不能撤回，网站仍可能在交易过期前广播；Registry 不参与 A 的协议层验签。

“累计签名上限”只统计本自动入口，包括失败/未知预留；不统计用户另外明确确认的普通签名交易，不代表已上链成交量。重新配置额度需要本机明确确认，不能由网站调用。

同一 Windows 用户下的恶意软件仍可能解封 DPAPI、修改或回滚本机账本。本方案约束遵守策略的代理，不是硬件隔离或链上强制托管限额；不宣称能抵御本机管理员或系统备份回滚。

## 本机 API

以下接口保留 localhost Host、Origin、JSON、HttpOnly Cookie 与 CSRF 校验，无外部 CORS：

- `/api/execution/configure`：目标钱包必须已解锁；提供 owner、policy、confirm:true。policy 含 siteOrigin、recipient、maxPerTransfer/maxTotal（正整数字符串）、maxCount、maxFeeSun、expiresAt（毫秒）。保存前检查有效链上 grant。
- `/api/execution/status`：owner；返回策略状态和预留用量。
- `/api/execution/pause`：owner；持久暂停。
- `/api/rpc` 的 `autoSignTransfer`：仅已有连接可调用，不能修改或启用策略。

状态包括：未配置、ACTIVE、PAUSED、EXPIRED、CLOCK_ROLLBACK；额度耗尽后请求直接拒绝。策略错误统一返回 AUTO_EXECUTION；链上拒绝为 AUTHORIZATION；不退回普通自动签名，也不静默换新交易重试。

## 实施与验收边界

新增持久策略模块，接入 storage/server/本机页面/SDK/外部接入示例，并增加合成测试。额外修复自动恢复期间被手动锁定后异步结果重新启用签名器的窗口：恢复前后核对 Vault generation。

独立测试覆盖：默认关闭、明确同意、外站与收款人隔离、单笔/累计/笔数/费用限制、配置变化、持久预留、重复交易、未知结果、重启、暂停、过期、时钟回退、账本损坏，以及 HTTP 合成交易真实 secp256k1 签名和签名中撤销/暂停。Windows ACL 单独使用生产权限实现验证，全部只用临时合成数据。

最终测试数量与退出码见同包 `验证结果.txt` 和日志。未做真实用户浏览器操作或真实链上自动交易验收；不标为生产 VERIFIED。双认证器注册 UI、SyncAccount v1.1 部署、AGENT_GRANT 页面接线不在本次改动中；原 R2/R3 归档保留。
