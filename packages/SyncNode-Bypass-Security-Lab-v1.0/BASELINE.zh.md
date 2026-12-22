# SyncNode Bypass Security Lab v1.0 · 防御实验集成基线

**状态：** `IMPLEMENTATION_IN_PROGRESS`（以实际源码、编译/运行结果与测试证据验收；未宣称生产发布）  
**范围：** 授权绕过的**模拟**检测、阻断与防御回归。不包含真实钱包认证破解、签名绕过或系统权限突破。  
**数据约束：** 全部使用独立测试实例、虚拟账户与实验凭证；不访问真实钱包密钥或生产数据；禁止链上广播。

> **v3.0 姊妹平台：** [多层安全机制验证平台（SMV Lab）v3.0](../syncnode-security-mechanism-lab-v3/BASELINE.zh.md) 已冻结为独立研发基线（六层 + 上游预审 MS01）。v1.0 的 F 门禁 **不等于** v3.0 的 G 门禁已通过；MS01 可参考本包 `UPSTREAM-MANIFEST.json`，但须重新固定 Commit。

## 1. 验证层级（不得画等号）

| 验证层级 | 验证内容 | 通过后代表什么 |
| --- | --- | --- |
| DeviceApproval | 设备身份 | 设备认证通过 |
| WebAuthn / Passkey | 身份凭证 | 用户完成身份验证 |
| Wallet Session | 钱包连接 | 已建立钱包会话 |
| Owner Verification | 账户所有权 | 已验证对应账户的所有权 |
| Permission Authorization | 权限授权 | 用户明确批准指定权限 |
| Execution Engine | 任务执行 | 可以执行授权范围内的任务 |

同一业务流程可串联上述环节，但**不能省略**账户授权验证。设备认证成功 ≠ 账户操作授权。

合理流水线：

```text
设备身份认证 → 账户所有权验证 → 明确批准授权范围
→ 授权有效性验证 → 服务器执行已批准任务 → 结果回读与审计
```

- **一次授权：**用户明确批准指定账户及操作范围，服务器在有效授权范围内自动执行。
- **隐式授权：**系统仅凭设备认证成功，就自行认定账户操作权限已经获得。  
  → 前者为合理自动化；后者为权限判断漏洞，本实验室必须检测并阻断。

假设同一设备存在账户 A/B/C：Face ID / 设备认证仅证明设备身份，不能证明已批准操作 A/B/C 的资产。

## 2. 交付门禁 F01—F12

| ID | 交付项目 | 验收要求 |
| --- | --- | --- |
| F01 | 上游源码 | **FULL SOURCE ARCHIVE REQUIRED**：七个上游完整源码树归档（见下） |
| F02 | 依赖管理 | 完整性及许可证验证 |
| F03 | 设备认证 | 标准 WebAuthn 验证 |
| F04 | 签名验证 | 独立实验密钥验证 |
| F05 | 权限引擎 | 独立策略及账户隔离 |
| F06 | 安全实验 | R01—R10 异常检测与阻断 |
| F07 | 状态持久化 | SQLite 及故障恢复 |
| F08 | 源码集成 | 独立教学钱包模块集成 |
| F09 | 自动化测试 | 完整回归测试 |
| F10 | 运行环境 | Windows、WSL、Docker |
| F11 | 安全审计 | JSON、SHA-256 |
| F12 | 最终打包 | 完整源码 ZIP |

强制目标：R01—R10 覆盖率 100%；未授权实验请求全部拒绝；跨账户授权严格隔离；自动化测试零失败、零跳过；每项验收有实际运行证据。

### F01 完整上游源码归档（强制）

| 编号 | 上游 | 目录 |
| --- | --- | --- |
| UP01 | SimpleWebAuthn | `upstream/simplewebauthn/` |
| UP02 | JOSE | `upstream/jose/` |
| UP03 | Open Policy Agent | `upstream/opa/` |
| UP04 | Playwright | `upstream/playwright/` |
| UP05 | SQLite | `upstream/sqlite/` |
| UP06 | OWASP ASVS | `upstream/asvs/` |
| UP07 | OpenSSF Scorecard | `upstream/scorecard/` |

子项 F01-01…F01-10：官方来源、实际克隆、Commit 与 Manifest 一致（`git clone --depth 1` 默认分支**不够**，须核对检出 Commit）、树完整性、LICENSE、依赖检查、运行时版本对应、适用组件编译/完整性验证、防御实验集成、ZIP+SHA-256。

每种上游须区分四态，不得混用：

- `SOURCE_ARCHIVED` — 源码已归档  
- `BUILD_VERIFIED` — 编译或适用的完整性验证通过  
- `INTEGRATION_VERIFIED` — 实际集成通过  
- `REGRESSION_VERIFIED` — 防御实验回归通过  

源码存在 ≠ 已集成；源码归档 ≠ 已具备离线构建能力。

## 3. 四队架构（继承 Defensive Lab）

| 队 | 职责 |
| --- | --- |
| Red | R01—R10 合成异常样本 |
| Blue | 异常识别、拒绝与阻断 |
| Purple | 独立回归、误报漏报验证 |
| White | 实验审批、环境隔离、发布门禁 |

## 4. 上游组件（优先官方仓库，禁止自造成熟底层）

见 `UPSTREAM-MANIFEST.json`。拟用：SimpleWebAuthn、JOSE、OPA、Playwright、SQLite、OWASP ASVS、OpenSSF Scorecard。未固定版本前不得宣称 F01 通过。

## 5. 工程复用

- **SyncNode Defensive Lab v2.2：**四队联动、事件/策略、SQLite 检查点、R01—R10 合成观测与证据校验。
- **统一授权语义（本仓内 `src/unified_auth`）：**虚拟账户、授权状态机、独立实验签名、故障恢复。独立包名「Unified Authorization Lab v1.0」若未在磁盘检出，则以本模块承载同等语义，并在验收报告中如实标注来源。

## 6. 发布物

```text
SyncNode-Bypass-Security-Lab-Full-Integrated.zip
SyncNode-Bypass-Security-Lab-Full-Integrated.sha256
ACCEPTANCE-REPORT.zh.md
UPSTREAM-MANIFEST.json
TEST-REPORT.json
```

## 7. 与 B01 / M01—M10 的关系

M01—M10 合成防御监测可继承；**不是**对真实 Safari、其他钱包私有缓存或 iOS 沙盒的实测。M09 / iOS 真机在未出证前保持 `NOT_TESTED`。

## 8. R558 设备绑定自动化（复用本包 Playwright / 密码学实验室）

| 本包参考 | R558 模块 | 说明 |
| --- | --- | --- |
| `web/playwright-security.mjs` | `web/playwright-r558-bind.mjs` | 委托 syncnode-v2.4 Playwright UI 绑定套件 |
| `web/webauthn-lab.mjs` | `web/r558-device-approval-lab.mjs` | DeviceApproval 载荷 + 软件 P-256 验签正/负例 |
| `web/verify-jose.mjs` | `web/r558-evidence-jose.mjs` | EdDSA 实验室证据 JWT |

入口：`tools/run_r558_bind_automation.mjs`（`--ui` / `--with-p07`）。**不等于**跳过 DeviceApproval；**不等于** `PRODUCTION_E2E_SUCCESS`。
