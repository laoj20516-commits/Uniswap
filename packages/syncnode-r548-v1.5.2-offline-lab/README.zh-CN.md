# SyncNode R5.48 v1.5.2 — 独立离线实验工程

状态：`PARTIAL_OFFLINE_LAB` · `FINAL_RELEASE=BLOCKED` · `PRODUCTION_E2E_SUCCESS=false`

本工程是**独立离线实验**：模拟钱包、模拟设备持有人、模拟批准服务、实验 KeyVault。服务只监听 `127.0.0.1`，网络固定为 `lab-offline`，不连接 Nile/主网，不读取任何真实密钥。R5.48 产品代码未被修改。

## 一、真实故障诊断结论（来自本机源码与运行状态）

| 现象 | 结论 |
| --- | --- |
| `DEVICE_APPROVAL_TIMEOUT` + `HOLDER_APPROVAL_WAIT` | 走的是产品中**权威的服务端过期路径**（`device-binding-ui.js` 的 G3-F01）。G3-F02（按服务端约 300s 窗口轮询）与 G3-F07 已在产品中。若只是本机提前停等，会显示 `CLIENT_WAIT_ELAPSED` 而不是超时。即：配对设备持有人在有效期内**确实没有批准**。 |
| 无法区分"未送达"与"已送达未批准" | 产品代码自己注明：中继**不提供送达回执**。这是真实缺口，本实验用送达回执 + 心跳演示了补法，**未改动产品**。 |
| `boundDeviceCount=0`、`vaultConfigured=false`、`DEVICE_TRUST_VERIFIED=false` | 绑定未完成的直接结果；G5 依赖 G3/G4，三者一致为未通过。 |
| Windows lab host | V2.4 `:8443`、V2.5 `:8785` 在运行；`r558-lab-host-device.mjs watch` **未运行**。它会以 lab host 设备身份签 DeviceApproval，**本轮刻意未启动**：对真实账户启动它等同于替代真实持有人批准。 |

真实账户要通过，仍须**真实配对手机的持有人在有效期内明确批准**。本实验不能、也不会替代这一步。

## 二、实验能力

- 批准生命周期诊断：离线 `HOLDER_OFFLINE`、未送达 / 已送达等待 `DEVICE_APPROVAL_REQUIRED`、本机停等 `CLIENT_WAIT_ELAPSED`、拒绝 `DEVICE_APPROVAL_REJECTED`、过期 `DEVICE_APPROVAL_TIMEOUT`、通信异常 `DEVICE_RELAY_UNAVAILABLE`（沿用 R5.48 代码词表）。
- 前端：重复点击只产生一个请求（幂等键 + 进行中锁）；刷新后续接同一请求；服务进程重启后续接；中继中断显示"状态未知"并自动恢复；非 JSON 响应显示恢复面板而不是白屏。
- G3/G4/G5 由同一服务端快照一次性推导（`src/gstate.mjs`），不会互相矛盾。
- 真实流程隔离门：`assertRealFlowInput` 拒绝任何带实验标记的批准 / 账户 / 网络。

## 三、运行

```powershell
cd packages\syncnode-r548-v1.5.2-offline-lab
node scripts\run-all.mjs     # 全部测试 + 证据 + ACCEPTANCE.json + SHA256SUMS + ZIP
npm start                    # 手动打开 http://127.0.0.1:8799
```

结果见 `ACCEPTANCE.json`（仅由本次运行生成）与 `evidence/`。

## 四、未完成（如实）

- Android APK 构建与模拟器 UI 验收：本机 SDK 缺 `platforms`、`build-tools`、`platform-tools`、`cmdline-tools`、AVD 与 Gradle，见 `evidence/android-env.json`。**未执行**。
- RC3 / RC3.1 / RC4.2 / Unified Authorization 组件复用：**不在本包**，由另一个独立工程 `packages/syncnode-v2.4/automation/offline-lab152/` 承担（崩溃恢复实验 + RC3/RC3.1/RC4.2 夹具）。本包与它无共用文件，两者分开维护；`run-all.mjs` 只读运行它的测试并写入 `ACCEPTANCE.json`。

## 五、Full Archive 核验（2026-12-21，Windows 实测）

- 归档已复制到 `D:\incoming\SyncNode-All-Sources-Offline-Lab-Full-Archive`（可用环境变量 `SYNCNODE_ARCHIVE_DIR` 指定其他位置）。`SHA256SUMS.txt` 262/262、原始 ZIP 10/10 一致；外层 ZIP 无随附 `.sha256`，只记录哈希 `495a33cdcc52daa327233337d17e0c3eace16b4c17cc2bc1c9bf8cbdef189897`。
- 归档原样测试在 Windows 上为 **71/75**（归档声称的 75/75 来自 Linux）。4 项失败都是崩溃恢复测试断言 `signal === 'SIGKILL'`，Windows 上 Node 返回 `signal=null, status=1`。改为按平台判断后，余额、审计链和 SQLite 完整性检查全部通过，恢复逻辑本身没有问题。
- `offline-lab152` 已按平台修正这两处测试，本机复跑 75/75。
- 真实设备批准修复：需真机证据，**不宣称**。
