# Level 3 Phase 0 — 受控 Sepolia 验证方案（不广播）

**冻结边界：** 本文件只准备清单。广播须**单独明确授权**。正式 Level 3 入口继续 `unsupported`；allowlist 仍为空。证据只能经**独立验证工具**（`scripts/phase0WalletProbe.ts` + Phase 0 registry）采集，不得为了测试提前放开正式入口。

## 广播前清单（填空后才能申请授权）

证据进度见 [`LEVEL3_PHASE0_WALLET_EVIDENCE.md`](LEVEL3_PHASE0_WALLET_EVIDENCE.md)。  
**Phase 0 本轮已关闭为 BLOCKED**（[`LEVEL3_PHASE0_STATUS.md`](LEVEL3_PHASE0_STATUS.md)）。  
赞助路径：`selectedSponsorshipPath = none`。重开条件满足前：**不**填赞助广播清单、**不**申请广播；用户自付 ≠ 赞助 PASS。

| 项 | 填入值 | 备注 |
|---|---|---|
| 赞助路径 | **`none`（A 当前未满足未选用；B 签名门阻塞）** | 见 SPONSORSHIP_PATH；签名门未开不深验 PM |
| 测试钱包名称／版本 | MetaMask / `v13.52.0` | 浏览器 2026-10-17 已证 |
| Owner（EOA） | `0x87F0961C6E4e40948B222d247d7cCB102629A059` | 与浏览器 `selectedOwner` 一致 |
| 链 ID | `11155111`（Sepolia） | 已证 |
| 当前 delegation 代码／目标 | **尚未设置**（CLI：`code=null`） | ≠ 钱包不支持；设置需另授广播权 |
| 委托实现地址＋codehash | 候选 MetaMask `0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B`（尚未设到 Account 7） | 官方升级路径绑定此 impl；codehash／权限待设委托后复核 |
| 升级／管理权限结论 | DelegationManager `0xdb9B1e94…047dB3`；细节见接口文档 | 广播前须写清委托变更与退出 |
| 支持的调用接口 | Sepolia `atomicStatus: ready`（EIP-5792） | 需用户批准升级后才可原子执行；≠ 项目 EP／PM |
| 批量编码格式 | 预期 eip5792；**实际 payload 未采** | 广播前不调用 send |
| 签名格式 | **未采** | 禁止用 personal_sign 冒充；capabilities ≠ 签名证明 |
| 测试代币 | Sepolia USDC（或既有 canary 代币） | 小额；浏览器证据齐全后再钉死 |
| 额度上限 | _TBD_（建议 ≤ 1 USDC） | 申请广播前必填 |
| Treasury／Spender | _TBD_ | Level3PolicySpender 部署地址 |
| EntryPoint | `0x0000000071727De22E5E9d8BAf0edAc6f37da032` | v0.7（意图） |
| Paymaster | **阻塞** — 路径未选定 | A：当前未声明 7677；B：扩展只签 UserOp 门阻塞 |
| 预计费用／费用上限 | _路径选定后再填_ | 用户自付与赞助须分开授权与记账 |
| 操作内容 | _路径选定后再钉死_ | 精确 3-call 仅在赞助或自付方案明确后填写 |
| 委托变更 | 若探测时无委托，广播方案须写明是否／如何设置 7702 | 单独授权项 |
| 退出方式 | 停止广播；必要时 revoke；**不**写入正式 allowlist | |
| 预期证据 | 成功／失败／UNKNOWN 三分；`DELEGATED_NOT_ACTIVE` ≠ 成功 | |

## 证据采集路径（与正式入口隔离）

```text
phase0WalletProbe (RPC 只读)  +  phase0-browser-probe.html（MetaMask 会话）
  → LEVEL3_PHASE0_WALLET_EVIDENCE.md
  → 人工评审
  ≠ LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS
  ≠ Stub → estimate → Final → send
```

## 两次放行（本轮不做）

1. **验证注册表**：对应链 + 实现 + 已验证适配器写入 Phase 0 验证注册表 → Phase 0 评审。
2. **正式管道**：接通 Stub→estimate→Final→签名→send→链上证据→预算结算／恢复；赞助验收后再开受控用户入口。

## 本地已完成（不构成真钱包放行）

- 缺口清单：`docs/LEVEL3_PHASE0_GAP.md`
- 只读探针：`scripts/phase0WalletProbe.ts`
- 本地 harness + 负向：`tests/level3.phase0LocalHarness.test.ts`

本地 PASS ≠ 开放 MetaMask／Sepolia 广播路径。
