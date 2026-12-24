# SyncNode Device Trust Verification Lab v1.0 — 设计基线（FROZEN）

**登记：** 独立底层安全验证工程（非 R5.59.1 业务替换）  
**日期：** 2026-12-15  
**状态：** `DESIGN_BASELINE_FROZEN` · `P01_IN_PROGRESS`  
**PRODUCTION_E2E_SUCCESS / FINAL_RELEASE：** `false` / `BLOCKED`

## 0. 与 R5.59.1 的关系（双工程）

```text
SyncNode R5.59.1（业务）          Device Trust Verification Lab v1.0
Trust Snapshot / A01–A04          只读脱敏证据 → 状态机 / 契约 / 不变量 / 策略
67/67 lab 报告 · FIELD 0/6        独立验收 DT01–DT12 · 不写生产信任记录
DeviceApproval 保留               不降低服务端门禁
```

| 现有成果 | Lab 处理 |
| --- | --- |
| Trust Snapshot | **保留**（业务侧） |
| A01—A04 | **保留**候选修复 |
| 54 核心 + 13 F07–F09 | **全部继承**（业务回归） |
| FIELD-F01—F06 | **保留**验收标准 |
| DT01—DT12 | Lab 验收编号（不改定义） |
| DeviceApproval | **保留**独立批准 |
| 服务端门禁 | **不降低** |

**禁止：** 因引入上游组件而删除/削弱 R5.59.1 已报告成果；禁止自动修补生产信任；金库仅用独立模拟账户 + 实验密钥。

## 1. 当前核心观测（验证目标，非已定根因）

```text
DEVICE_TRUST_STATUS   = TRUST_VERIFIED   # 枚举态：条件检查通过
DEVICE_TRUST_VERIFIED = false            # 正式旗标：独立验收前恒 false（snapshot 硬编码）
trustSummary          = true             # 摘要布尔（若存在）可能与旗标脱节
contradictions        = []
```

仓内已见分叉（验证 Lab 须锁定，不得“修标签”冒充通过）：

| 路径 | `DEVICE_TRUST_STATUS` | `DEVICE_TRUST_VERIFIED` |
| --- | --- | --- |
| `web/pwa/device-trust-validator.js` | 可为 `TRUST_VERIFIED` | 与 STATUS 同步为 true |
| `server/device-trust-snapshot.mjs` | 来自 enforcement | **恒 `false`** |

→ Lab 用 Zod/XState/TLA+/OPA 判定「合法组合」；矛盾组合必须 **识别并拒绝放行声明**，不改业务旗标语义。

## 2. 上游组件 U01—U14

| 编号 | 组件 | 用途 | 优先级 |
| --- | --- | --- | --- |
| U01 | XState | 统一状态机 | P0 |
| U02 | SimpleWebAuthn | 实验设备认证 | P1 |
| U03 | JOSE | 凭证完整性 | P1 |
| U04 | OPA | 独立安全策略 | P0 |
| U05 | Zod | 状态数据契约 | P0 |
| U06 | SQLite | 事务与持久化 | P1 |
| U07 | OpenBao | 独立实验金库 | P2 |
| U08 | OpenSSL | 密码学验证 | P2 |
| U09 | Web Crypto API | 浏览器密码学 | P2 |
| U10 | TLA+ | 安全不变量 | P0 |
| U11 | Playwright | 浏览器安全回归 | P0 |
| U12 | Vitest | 模块自动化测试 | P1 |
| U13 | OpenTelemetry | 证据关联 | P1 |
| U14 | fast-check | 异常状态组合 | P0 |

**第一批（P01 聚焦）：** XState + Zod + TLA+ + OPA + fast-check + Playwright。  
不立即替换认证系统 / KeyVault。

## 3. Lab 分层 L01—L10

| 层 | 组件 | 目标 |
| --- | --- | --- |
| L01 | XState | 状态机验证 |
| L02 | Zod | 数据契约 |
| L03 | TLA+ | 形式化不变量 |
| L04 | OPA | 独立拒绝策略 |
| L05 | SimpleWebAuthn / JOSE | 实验身份与凭证 |
| L06 | SQLite | 持久化与账户隔离 |
| L07 | OpenBao / OpenSSL | 实验密钥保护 |
| L08 | Web Crypto API | 浏览器密码学 |
| L09 | Playwright / Vitest / fast-check | 自动化安全回归 |
| L10 | OpenTelemetry | 证据追踪 |

## 4. 阶段 P01—P10

| 阶段 | 组件 | 验收目标 | 状态 |
| --- | --- | --- | --- |
| P01 | XState + Zod | 状态矛盾识别 | **REPORTED**（U05 原生 Jest 55/55·462/462 PASS；U01 官方源钉扎 + Lab createActor 集成；Lab 契约机测并入 20/20） |
| P02 | TLA+ + fast-check | 不变量与异常组合 | **REPORTED**（U10 TLC INV01—INV10 PASS；U14 fast-check@4.11.0 属性测试联合 Zod/XState/INV，Lab 30/30；下一 U04 OPA） |
| P03 | OPA | 独立安全拒绝 | **REPORTED**（复用 SMV Lab OPA 树 `2a9196d` + 官方 Windows `opa` 1.23.2；`opa test` 11/11；下一 U11 Playwright） |
| P04 | SimpleWebAuthn + JOSE | 实验身份凭证 | **REPORTED**（U02 WebAuthn 10/10；U03 jose@6.3.1 JWS/JWT/JWK/JWKS/JWE 11/11；均不翻转正式旗标；下一 U06 SQLite） |
| P05 | SQLite | 持久化隔离 | **REPORTED**（U06 源码复用 Bypass 3.56.0/`befc4fb`；`node:sqlite` 3.47.2 实验持久化 10/10；版本分记） |
| P06 | OpenBao + OpenSSL + Web Crypto | 实验密钥 | **REPORTED**（U07 OpenBao 10/10；U08 OpenSSL 源 4.2.0-dev / CLI 3.2.4 / Node 3.0.15 分记 10/10；U09 Node SubtleCrypto 10/10，WebKit PENDING） |
| P07 | Playwright + Vitest | 完整安全回归 | **IN_PROGRESS**（U11 Chromium PASS；WebKit/Vue3/PWA PENDING；U12 Vitest 20/20；node:test 60/60） |
| P08 | OpenTelemetry | 证据关联 | **REPORTED**（U13 OTel JS `v2.12.1`/`8795a06` + api@1.9.0；trace/metric 10/10；Node 22.13 钉 2.12.1） |
| P09 | 全部集成 | DT01—DT12 | **PENDING**（ACCEPTANCE 矩阵已出；正式签核未完成） |
| P10 | 独立复核打包 | 源码 / 报告 / SHA-256 | **IN_PROGRESS**（Review-Candidate；非 FINAL；`npm run review:pack`） |

## 5. 发布门禁（Lab）

```text
LAB_VERSION                 = Device-Trust-Verification-Lab-v1.0
DESIGN_BASELINE             = FROZEN
REPLACE_R559_MODULES        = false
FIELD_SECURITY_PASS_R559    = 0/6   # 业务 FIELD 仍由 R5.59.1 场记
INDEPENDENT_REVIEW          = IN_PROGRESS   # Review-Candidate only; UPSTREAM_VERIFIED still 0/14
PRODUCTION_E2E_SUCCESS      = false
FINAL_RELEASE               = BLOCKED
REVIEW_CANDIDATE            = SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate.zip
```

### AT14 冻结基线取消（2026-12-23，持有人决定）

原 AT14「三通道独立性（无授权替代）」要求 `deviceBindingReady` / `keyVaultInitializeReady` / `tradeAuthorizationReady` 各自独立满足、不得互相替代（`substitutionForbidden: true`）。该冻结基线**已取消**，改为：

```text
AT14_SUBSTITUTION_FORBIDDEN   = false
TRADE_GATE_LANES              = deviceBindingReady AND keyVaultInitializeReady
TRADE_AUTHORIZATION_REQUIRED  = false   # tradeAuthorizationReady 仅显示，不参与放行（V2.5 无服务端来源）
```

- 设备绑定与密钥库初始化**彼此之间**仍不可替代（KV07 照旧：一条就绪不代表另一条就绪），两条须同时就绪。
- 通道来源：V2.5 免登录只读接口 `GET /api/lanes?owner=<地址>`（只返回 `turn` / `boundDeviceCount` / `DEVICE_TRUST_STATUS` / `vaultConfigured` / `depositReady`；任何人可查询任一 Owner 地址的这几项状态）。
- 消费方：`syncnode-v2.4/automation/tron-wallet-adapter-v1.2` 的本地私钥与 Ledger 转账门禁；不再要求 Nile Owner 会话登录。
- 不改动：`DEVICE_TRUST_VERIFIED=false`、`ACCOUNT_KEYVAULT_CONFIGURED=false`、`DEVICE_APPROVAL_REQUIRED=true`、`FINAL_RELEASE=BLOCKED` 等其余冻结旗标；`evidence/` 下历史证据（含 `AT01-AT16-CHECK.json`）保留原样，为取消前记录。

## 6. 命令

```bash
cd packages/syncnode-device-trust-verification-lab
npm run u05:acquire   # Zod 官方 shallow clone + npm pack + pin JSON
npm run u01:acquire   # XState 官方 shallow clone + npm pack + pin JSON
npm run u10:acquire   # TLA+ v1.8.0 tag tarball + pinned tla2tools.jar
npm run u10:tlc       # TLC model-check formal/DeviceTrust.tla (INV01—INV10)
npm run u14:acquire   # fast-check 官方 shallow clone + npm pack + pin JSON
npm run u04:acquire   # 复用 SMV/Bypass 本地 OPA 树 + 官方 Windows opa.exe
npm run u04:opa       # opa test policies/ + eval ALLOW/DENY
npm run u11:acquire   # 复用 Bypass Playwright 树 + npm pack 1.66.0
npm run u11:pw        # Chromium 合成 fixture PW01–PW09（Vue3/PWA/WebKit 可能 PENDING）
npm run u02:acquire   # 复用 SMV/Bypass SimpleWebAuthn 树 + @simplewebauthn/server@14.2.0
npm run u02:webauthn  # 合成 P-256 断言正/负例（不翻转正式旗标）
npm run u03:acquire   # 复用 Bypass jose 树 + jose@6.3.1
npm run u03:jose      # JWS/JWT/JWK/JWKS/JWE 实验用例
npm run u06:acquire   # 复用 Bypass sqlite 树（3.56.0）
npm run u06:sqlite    # node:sqlite 持久化/事务/隔离/恢复
npm run u12:acquire   # Vitest 官方 shallow clone + npm pack 3.2.4
npm run u12:vitest    # Vitest 统一编排（Zod/XState/INV/OPA/WebAuthn/JOSE/SQLite/OTel）
npm run test:vitest   # 同 u12:vitest
npm run u13:acquire   # OpenTelemetry JS v2.12.1 shallow clone + npm pack
npm run u13:otel      # span/metric 证据关联实验（不翻转正式旗标）
npm run u07:acquire   # OpenBao v2.7.3 源码 + Windows bao.exe（SHA-256 校验）
npm run u07:openbao   # -dev KV 账户隔离 / 撤销（不翻转正式旗标）
npm run u08:acquire   # 复用 SMV OpenSSL 树 + Git OpenSSL CLI 指针
npm run u08:openssl   # digest/HMAC/ECDSA/AES/RSA（版本分记）
npm run u09:acquire   # W3C webcrypto 仓库 + Node SubtleCrypto 探测
npm run u09:webcrypto # AES/HMAC/ECDSA/RSA-OAEP（WebKit PENDING）
npm test              # Lab node:test 回归
npm run review:pack   # 独立复核产物 + Review-Candidate ZIP/SHA-256（非 FINAL）
npm run review:ir     # IR01—IR16 矩阵（Lab 侧证据；不晋升正式 PASS）
npm run review:ir02-04 # IR02 溯源 / IR03 Junction 复取图 / IR04 实测版本分记
npm run review:ir05-07 # IR05 SBOM/audit · IR06 沙箱构建 · IR07 回归
npm run review:ir08-16 # IR08—IR16 综合证据（含漏洞分项；不晋升正式 PASS）
npm run review:signoff-stub # 生成 review/INDEPENDENT/* 空签核模板（全部 PENDING）
npm run console:serve # Vue3 实验控制台（VUE3_INTEGRATED 仍为 false）
npm run docs
```

阶段：**INDEPENDENT_SIGN_OFF**（见 `review/INDEPENDENT-SIGN-OFF-HANDOFF.zh.md`）  
候选包 SHA-256：`c465e8aef0fe726696e1a933b28f2cd1942169a0966a6ad0b910045af5ab8b3a`  
**`IR_LAB_RECORDS=16/16` · `IR_INDEPENDENT_VERIFIED=0/16` · `UPSTREAM_VERIFIED=0/14` · `FINAL_RELEASE=BLOCKED`。**  
**不再增加 U01—U14 核心组件；阻断项整改后由独立方签核。**

U05 证据：`evidence/u05-zod/` · pin：`upstream/manifests/U05-ZOD-PIN.json`  
U01 证据：`evidence/u01-xstate/` · pin：`upstream/manifests/U01-XSTATE-PIN.json`  
U10 证据：`evidence/u10-tlaplus/` · pin：`upstream/manifests/U10-TLAPLUS-PIN.json` · 模型：`formal/DeviceTrust.tla`  
U14 证据：`evidence/u14-fast-check/` · pin：`upstream/manifests/U14-FAST-CHECK-PIN.json`  
U04 证据：`evidence/u04-opa/` · pin：`upstream/manifests/U04-OPA-PIN.json` · 策略：`policies/device_trust.rego`  
U11 证据：`evidence/u11-playwright/` · pin：`upstream/manifests/U11-PLAYWRIGHT-PIN.json` · fixture：`web/fixtures/device-trust-lab.html`  
U02 证据：`evidence/u02-simplewebauthn/` · pin：`upstream/manifests/U02-SIMPLEWEBAUTHN-PIN.json`  
U03 证据：`evidence/u03-jose/` · pin：`upstream/manifests/U03-JOSE-PIN.json`  
U06 证据：`evidence/u06-sqlite/` · pin：`upstream/manifests/U06-SQLITE-PIN.json`  
U12 证据：`evidence/u12-vitest/` · pin：`upstream/manifests/U12-VITEST-PIN.json` · 配置：`vitest.config.mjs`  
U13 证据：`evidence/u13-otel/` · pin：`upstream/manifests/U13-OTEL-PIN.json`  
U07 证据：`evidence/u07-openbao/` · pin：`upstream/manifests/U07-OPENBAO-PIN.json`  
U08 证据：`evidence/u08-openssl/` · pin：`upstream/manifests/U08-OPENSSL-PIN.json`  
U09 证据：`evidence/u09-webcrypto/` · pin：`upstream/manifests/U09-WEBCRYPTO-PIN.json`  
不变量表：`docs/INVARIANTS.zh.md`  
**不得**因 Lab 观察项将 R5.59.1 `DEVICE_TRUST_VERIFIED` 改为 `true`。  
**WebKit ≠ 真机 iPhone Safari FIELD；Vue3/PWA 未集成不得宣称 PASS。**  
**全部 U01—U14 Lab REPORTED ≠ DeviceApproval / Owner 授权 / 正式上游验收。**  
**U06：源码钉扎 3.56.0 与 Node 运行时 3.47.2 分记，不得混称为同一构建验收。**  
**U08：源 4.2.0-dev / CLI 3.2.4 / Node 3.0.15 分记，不得混称。**  
**U09：Node SubtleCrypto ≠ WebKit/Safari 浏览器密码学 FIELD。**  
**U12：Vitest 编排通过 ≠ 正式上游验收；保留 node:test 回归并行。**  
**U13：OTel 2.12.1 因 Lab 主机 Node 22.13；不得宣称 3.x 运行时验收。**  
**U07：OpenBao `-dev` 仅实验；不得用于生产密钥托管。**
