# MetaMask EIP-7702 + ERC-4337 + Permit2

# Level 3 V6.2 — Solidity 安全修复、授权验证与生产实施完整规范

**文档版本：V6.2 FINAL SECURITY HARDENING BASELINE**  
**日期：2026-10-17**  
**当前状态：脚手架 + 本地逻辑已落地 / 真实钱包执行链路未验证 / Phase 0 unsupported / Sepolia BLOCKED / 主网 BLOCKED**

> 实施状态以 [packages/SyncNode_R2_Final/docs/LEVEL3_V6_2.md](packages/SyncNode_R2_Final/docs/LEVEL3_V6_2.md) 为准。不得把设计或脚手架完成等同于钱包可用或生产就绪。

## 准确边界

| 已有 | 尚未有 |
| --- | --- |
| Level 3 合约／适配器／校验器／前后端脚手架与本地测试 | 真实 MetaMask 7702 执行链路验证 |
| `validateLevel3Sponsorship` | Level 3 的 Stub → estimate → Final → send 接通与验收 |
| Phase 0 返回 `unsupported` | allowlist 中的已验证实现 |

Level 2／ERC-2612 **独立运行**，语义不变；其 Sepolia 结果不得记为 Level 3 PASS。

## 三个不可扩大的授权边界

1. **`activate()` 不能扩大用户授权** — 只验证既有权限并激活；仅有 ERC-20／Permit2 allowance 不足以证明完整业务策略同意。
2. **运营角色不能绕过用户授权** — operator 身份不能单独构成资产转移授权。
3. **升级不能自动扩大既有权限** — Level 3 Spender 不可升级、一部署一策略。

## Phase 0：加入 allowlist 之前必须具备的证据

**不能**仅因「MetaMask 能设置 7702 委托」就写入 allowlist。须对**对应链、对应实现**证明：

1. 委托实现的地址、runtime 代码哈希及升级／管理权限（或不可升级证明）。
2. 钱包实际使用的签名方式与批量调用编码格式。
3. 原 EOA 同时是执行者与资产 owner（`owner == executionAccount`）。
4. 指定 EntryPoint／Paymaster 能完成操作。
5. 篡改调用、错误签名、重放、错误 Paymaster 均被拒绝。
6. 后端能完整核验成功、失败与 UNKNOWN（含「已委托但执行失败」不得标成功）。

证据齐全后，仅将**该链上已验证的实现**加入 allowlist，再开放**受控** Sepolia 验收。

## 赞助链路（与校验器分离）

`validateLevel3Sponsorship` **不等于** Stub → estimate → Final → send 已接通。后者须在 Phase 0 通过后单独接线并验收；Level 2 Controlled4337 闸门检查不得删除。

## 与现仓路径

| 路径 | 状态 |
| --- | --- |
| Level 2 Direct4337 | FROZEN／VALIDATION PENDING — **不改语义** |
| ERC-2612 Sponsored Executor | C-local 已过；C-Postgres 待办 — **不改语义** |
| Level 3 | 脚手架已落地；Phase 0 **unsupported**；Sepolia／主网 **BLOCKED** |
