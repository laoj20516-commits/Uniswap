# SyncNode TronLink 官方上游参考与独立钱包模拟集成实施手册 v1.0

> 文档日期：2026-12-18  
> 目标工程：`D:\my-uniswap-interface-main`  
> 基线：SyncNode TRON Wallet Connection & Simulation Lab v1.0（P01—P07、T01—T15）  
> 状态：`DESIGN_CANDIDATE / UPSTREAM_REFERENCE_VERIFIED`（仅公开页面核验，未执行源码构建或验收）

## 1. 实施目标

以 TronLink 官方公开源码及 TRON 钱包连接标准为参考，建立可独立构建、运行、测试及审计的本地模拟环境。沿用已有 SyncNode 控制台，不重构 R5.48 + V2.5，不替换现有产品授权链。

最终交付包含：

- 官方来源登记、许可证、版本锁定及供应链证据；
- 独立、可识别的 SyncNode Lab 钱包界面及 Chrome MV3 实验扩展；
- 本地连接生命周期、请求确认、权限状态机、签名格式验证和拒绝路径；
- 模拟账户、虚构余额、实验签名标记、隔离审计及可重复测试；
- 源码、锁文件、运行日志、测试报告、验收记录和完整性校验。

**隔离原则：** 这是本地实验项目，不是 TronLink 官方钱包的仿冒或替代版本。不复刻官方标识和视觉上不可区分的界面，不接收真实助记词、私钥、钱包密码或 Keystore，不注入或监听第三方网页，不连接真实钱包进行自动授权，不生成生产网络可用的签名或广播交易。真实账户仅可在另外的合法只读流程中核验公开链上数据；不纳入模拟钱包权限操作。

## 2. 官方上游来源与状态

### 2.1 TronLink 直接参考源

| 编号 | 官方来源 | 公开页面核验与用途 | 许可证/限制 |
| --- | --- | --- | --- |
| TL01 | [TronLink/tronlink-extension](https://github.com/TronLink/tronlink-extension) | Public；默认分支页面显示 develop；React/浏览器扩展，根目录展示 manifest、packages、构建配置、Yarn lockfile；README 包含全部源码、后台及 Popup 构建类别 | 页面未明确显示复用许可证，需单独核验；暂只做架构阅读，不复制分发、不复用品牌素材 |
| TL02 | [TronLink/tronlink-extension-core](https://github.com/TronLink/tronlink-extension-core) | Public；默认分支页面显示 main；TypeScript/JavaScript 底层钱包引擎，包含 src、demo、Jest、pnpm lockfile | GitHub 页面显示 Apache-2.0；固定具体提交后保留 LICENSE、适用通知与修改说明 |
| TL03 | [TronLink 官方开发文档源码](https://github.com/TronLink/docs) | Provider 发现、账户与网络事件、连接接口的官方参考 | 文档及代码许可证需分别核验，不将官方 Provider 伪装成实验 Provider |

网页直接核验日期为 2026-12-18。TL01 与当前 Chrome Web Store 发行版的版本对应关系未证明。TL02 的页面许可证状态已看到，但本地 LICENSE 均尚未逐版本复核。Release、Tag、Commit、文件哈希及原生测试尚未实际执行。

### 2.2 继承 U01—U06

| 编号 | 官方上游及资料 | 本项目用途 |
| --- | --- | --- |
| U01 | [WalletConnect TRON 源码](https://github.com/tronweb3/walletconnect-tron) · [TRON 文档](https://developers.tron.network/docs/walletconnect-tron) | 连接协议语义与生命周期参考；实验用本地模拟消息，不使用真实钱包配对 |
| U02 | [TronWallet Adapter 源码](https://github.com/tronweb3/tronwallet-adapter) · [官方文档](https://developers.tron.network/docs/tronwallet-adapter) · [API 文档](https://walletadapter.org/docs/) | 连接状态、账户切换和错误模型参考 |
| U03 | [TronWallet Adapter 上游仓库](https://github.com/tronweb3/tronwallet-adapter) | 在固定版本后核对其适用测试；不得假定指定 E2E 子目录或测试均存在 |
| U04 | [Playwright](https://github.com/microsoft/playwright) · [扩展测试指南](https://playwright.dev/docs/chrome-extensions) | 独立 Chromium 配置、扩展 UI 和本地 E2E |
| U05 | [Reown 文档](https://docs.reown.com/) · [Reown 示例组织](https://github.com/reown-com) | 钱包会话及批准/拒绝设计参考；具体示例仓库和版本待锁定 |
| U06 | [TRON 开发者文档](https://developers.tron.network/) | Nile 公开数据核验的独立只读参考；不进入本地模拟签名链 |

### 2.3 新增 U07—U13

| 编号 | 上游链接 | 选用理由 |
| --- | --- | --- |
| U07 | [Chrome Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3/) | 实验扩展的运行框架 |
| U08 | [WXT 源码](https://github.com/wxt-dev/wxt) · [文档](https://wxt.dev/) | 可选扩展工程构建；先核验与项目现有工具链兼容性 |
| U09 | [Chrome Runtime API](https://developer.chrome.com/docs/extensions/reference/api/runtime) | 扩展自身组件间通信 |
| U10 | [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) | 候选接口参考；第一阶段不启用原生主机权限，优先本地模拟服务 |
| U11 | [XState](https://github.com/statelyai/xstate) · [文档](https://stately.ai/docs) | 请求与会话状态机；固定稳定版本，不默认使用 beta |
| U12 | [Zod](https://github.com/colinhacks/zod) · [文档](https://zod.dev/) | 输入输出契约校验 |
| U13 | [SQLite](https://sqlite.org/docs.html) | 本地合成事件、审计和恢复验证 |

以上链接是选型与来源入口，不代表每项已下载、全部许可证已核验或已通过测试。TL/U 编号保持稳定，不在此阶段增加核心组件。

## 3. 集成范围与目录

建议先在隔离工作树内审批目录布局，确认现有包名是否已占用；以下是拟定目录，并非已创建的文件。

```text
my-uniswap-interface-main/
├── upstream/
│   └── reference-register/           # 上游登记与许可证证据
├── packages/
│   └── syncnode-tron-wallet-lab/
│       ├── README.zh-CN.md
│       ├── BASELINE.zh-CN.md
│       ├── package.json
│       ├── extension/                # 原创、带实验标识的扩展
│       │   ├── popup/
│       │   ├── service-worker/
│       │   └── manifest.json
│       ├── mock-wallet/              # 虚构账户与本地批准器
│       ├── contracts/                # 输入输出类型与 Zod
│       ├── session-machine/          # XState 状态机
│       ├── fixtures/                 # 只允许 LAB_ 合成样本
│       ├── audit/                    # 本地 SQLite 事件与只读报告
│       ├── adapters/                 # 实验控制台薄适配
│       ├── tests/
│       │   ├── unit/
│       │   ├── integration/
│       │   └── e2e/
│       └── evidence/
│           ├── SOURCE-MANIFEST.json
│           ├── VERSION-LOCK.json
│           ├── LICENSE-REGISTER.md
│           ├── TEST-RESULTS.json
│           └── ACCEPTANCE.json
└── .cursor/rules/                    # 沿用仓库规则
```

上游允许复用的组件与本地适配代码分离。未确认许可的前端只保留来源登记与独立架构说明，不复制源文件到交付物。不得在原有生产目录中添加实验签名器、修改 Owner 校验或关闭 DeviceApproval。

## 4. 模块职责

| 模块 | 职责 | 主要产出 |
| --- | --- | --- |
| M01 来源登记 | 核对归属、版本、许可证、当前公开状态 | SOURCE-MANIFEST |
| M02 本地扩展 | 明确实验标识、虚构余额、连接与断开展示 | 本地 MV3 扩展 |
| M03 Mock Wallet | LAB_ 账户、合成请求的批准/拒绝 | 纯实验响应 |
| M04 契约验证 | 校验类型、版本、长度、枚举、必填项 | Schema 与错误码 |
| M05 会话机 | 会话创建、过期、断开及恢复 | 状态转换与事件 |
| M06 权限模型 | 独立模拟权限、账户一致性、最小许可 | 判定结果 |
| M07 完整性验证 | 非 TRON 兼容的实验签名标记与请求完整性 | 正/负测试 |
| M08 审计 | 脱敏记录、持久化及报告 | SQLite/JSON |
| M09 控制台适配 | 现有 SyncNode 只读实验状态展示 | 独立 Lab 面板 |
| M10 自动化测试 | 单元、集成、E2E 与恢复 | 测试日志及验收矩阵 |

## 5. 数据契约与状态机

### 5.1 实验请求协议

自定义协议名 `syncnode.lab.v1`，仅供独立实验应用使用，不冒充、替换或注入真实 TronLink Provider。允许的实验动作包括连接、断开、查看虚构账户、发起合成批准请求、取消及读取实验状态。

最小数据字段：

| 字段 | 含义及要求 |
| --- | --- |
| protocol | 固定 syncnode.lab.v1 |
| requestId | 每次请求唯一 |
| sessionId | 实验会话标识 |
| accountId | LAB_ 命名空间的虚构账户 |
| action | 仅实验动作白名单 |
| createdAt / expiresAt | 请求有效期 |
| payloadDigest | 合成展示内容的完整性摘要 |

响应为 APPROVED、REJECTED、EXPIRED 或 ERROR 等状态，实验凭证必须使用 LAB_ 标记、与生产签名格式不兼容；不得输出真实交易签名或可广播交易。审计仅保存必要标识、状态和脱敏摘要。

### 5.2 会话状态

```text
DISCONNECTED → CONNECT_PENDING → CONNECTED
                         └─────→ REJECTED / EXPIRED

CONNECTED → APPROVAL_PENDING → APPROVED / REJECTED / EXPIRED
     └────→ DISCONNECTED

账户变更、会话失效、服务重启 → 重新建立会话
异常或证据不足 → ERROR / 安全关闭
```

连接成功不表示批准成功；批准某个实验请求不表示批准后续请求。不得硬编码通过，不将 UI 不可见或关闭当作批准，不将实验签名结果当作 Owner 签名。

### 5.3 界面与交互

- 采用自有 SyncNode Lab 视觉设计，显著展示“仅实验模拟 / 不含真实资产”。
- 显示虚构账户 ID、模拟资产、当前会话状态、请求详细摘要。
- 批准与拒绝按钮明确、均可访问；批准前呈现请求内容；超时自动失效。
- 没有助记词导入、私钥导入、真实钱包解锁或系统凭据采集页面。
- 扩展权限采用最小集合，不读取第三方站点、剪贴板、密码或浏览历史，不启用全站 host permissions。

## 6. P01—P07 实际实施顺序

| 阶段 | 具体实施事项 | 阶段完成标准 |
| --- | --- | --- |
| P01 来源核验 | 登记 TL01/TL02/TL03 与 U01—U13；核对许可范围与标志素材、当前版本关系；对可复用组件锁定 Tag/Commit | 不明许可证组件阻断复用，登记记录完整 |
| P02 独立工程准备 | 检查现有仓库和包名；按本仓库的 Node/包管理器约束建立独立包；确认 lockfile、类型检查和测试配置 | 独立包可安装、可类型检查、未改生产代码 |
| P03 Mock 核心 | 实现实验账户、契约、会话状态机、权限判定、拒绝和超时 | 已实际执行单元测试；不存在通过常量替代状态机 |
| P04 扩展与界面 | 实现原创 Popup、实验请求详情及批准/拒绝；本地实验 UI 通信；不接入任意网页 | 独立 Chromium 可运行；界面显示模拟标识 |
| P05 控制台与审计 | 本地 SQLite 合成事件，事务与恢复；现有控制台以独立只读面板显示结果 | 合成审计记录完整；生产状态不被修改 |
| P06 自动化 | 单元、集成、独立 Chromium E2E；覆盖断开、账户变更、请求失效、服务重启；保存证据 | T01—T15 实测；未执行项不得记 PASS |
| P07 发布 | 复核许可证、SBOM、依赖安全、测试证据、隔离性，生成源码归档与 SHA-256 | 全部门禁通过才可标记 LAB_RELEASE；否则保留 CANDIDATE |

### P01 执行记录模板

每个上游资源单独记录：ID、官方 URL、获取时间、Tag、Commit、原始许可证、锁文件、来源核验状态、归档 SHA-256、适用构建/测试结果、使用范围及风险。版本值必须来自实际记录，不能填写猜测值。

### P02—P04 开发规则

- 按仓库 `.cursor/rules/typescript-no-as-unknown.mdc` 及 `writing-tests.mdc`；TypeScript 避免不安全的 `as unknown as T`。
- 单测优先验证行为而非内部实现；集成验证实际状态机与存储；E2E 使用专用本地 Chromium 配置、独立临时浏览器数据，不使用日常浏览器用户资料。
- 依赖版本固定、保留原始锁文件及构建日志；具体脚本名以实际 package.json 为准。
- 可复用的通用依赖使用其官方构建和测试说明，保存退出码及日志；不要把上游 README 的指令存在当作构建通过。
- 扩展服务 Worker 恢复后应重新检查会话及请求状态；不能因为旧状态缓存仍存在而扩大实验权限。

### P05 接入现有 SyncNode

现有控制台只消费脱敏实验状态，如 labSessionState、labApprovalState、testRunId、failedCases、evidencePath。明确区分模拟结果和生产结果，禁止实验面板写入真实 Owner/Active、设备绑定或交易授权。保持原有产品门禁和生产 E2E 字段不变；实验通过不抬升产品状态。

## 7. T01—T15 验收矩阵

统一初始状态：`NOT_RUN`。每项测试保存测试名称、运行时间、实际结果、错误、退出码和证据路径。

| 编号 | 测试 | 期望 |
| --- | --- | --- |
| T01 | 本地扩展启动与模拟标识 | 界面可加载，明确为 Lab |
| T02 | 虚构账户列表 | 仅存在 LAB_ 账户 |
| T03 | 模拟连接明确批准 | CONNECTED |
| T04 | 模拟连接拒绝 | REJECTED；无有效会话 |
| T05 | 请求超时 | EXPIRED；不得迟到批准 |
| T06 | 断开与刷新 | 旧会话失效 |
| T07 | 切换虚构账户 | 原账户请求失效 |
| T08 | 合成权限内请求批准 | 仅返回 LAB_ 实验结果 |
| T09 | 模拟权限不足 | 拒绝，生成拒绝证据 |
| T10 | 非法契约或未知实验动作 | REJECTED 或 ERROR |
| T11 | 合成请求内容被更改 | 完整性验证拒绝 |
| T12 | 重复合成请求 | 拒绝重复执行 |
| T13 | 会话或服务异常恢复 | 重新检查状态、安全关闭 |
| T14 | SQLite 重启与事务完整性 | 数据一致；未提交状态不生效 |
| T15 | 综合隔离性 | 无真实钱包凭证、无第三方访问、无生产签名与广播 |

额外检查：扩展构建产物不包含生产私钥处理入口或官方品牌素材；实验审批、会话状态与审计结果应独立校验。试验过程如有任何生产凭证或网络广播迹象立即停止并记录异常。

## 8. 供应链与证据要求

- SOURCE-MANIFEST：上游 ID、URL、版本标识与文件摘要。
- VERSION-LOCK：实际版本、Commit、依赖版本与锁文件摘要。
- LICENSE-REGISTER：适用许可证、版权及通知信息、允许与禁止使用范围。
- SBOM：基于已安装真实依赖生成；不以人工资源列表代替。
- SECURITY-REPORT：已知依赖风险扫描结果、未解决事项、工具版本。
- TEST-RESULTS：逐测试结果及真实运行日志；测试失败保留原始信息。
- ACCEPTANCE：P01—P07、T01—T15、最终门禁、作者执行与独立复核状态。
- SHA256SUMS：交付归档及关键证据文件的实际 SHA-256 值。

验收记录不得含真实账号凭证、私钥或密码。任何外部依赖风险和上游版本/许可不明项应保留未解决状态。

## 9. 最终门禁

| 门禁 | 完成条件 |
| --- | --- |
| G01 | 来源登记及锁定真实存在 |
| G02 | 许可证确认；未授权素材未复用 |
| G03 | 独立构建及实际运行证据完整 |
| G04 | T01—T15 实际通过 |
| G05 | 安全隔离和最小权限通过 |
| G06 | SQLite 审计、恢复及脱敏通过 |
| G07 | SBOM 与依赖风险记录完整 |
| G08 | 产品工程未受实验行为影响 |
| G09 | 归档、SHA-256 及独立复核完整 |

计划交付名称：

- SyncNode-Tron-Wallet-Lab-v1.0-Candidate.zip
- SyncNode-Tron-Wallet-Lab-v1.0-Candidate.sha256
- BASELINE.zh-CN.md
- FINAL-REPORT.zh-CN.md
- ACCEPTANCE.json
- TEST-RESULTS.json
- SOURCE-MANIFEST.json
- VERSION-LOCK.json
- LICENSE-REGISTER.md
- SBOM 与安全报告及原始日志

只有实际全部通过才能将 Candidate 升级为 Lab Release。当前仅交付本实施手册，未生成源码 ZIP。

## 10. 本次状态与下一步

| 项目 | 目前状态 |
| --- | --- |
| TronLink 官方扩展及 Core 公开入口 | 已核验公开页面 |
| 扩展前端许可 | 待确认 |
| Core Apache-2.0 | 公开页面已确认；本地固定版本复核待执行 |
| 与当前发行版一致性 | 未证明 |
| 上游版本锁定和本地源码获取 | NOT_RUN |
| P01—P07 实施 | NOT_RUN |
| T01—T15 | 0/15 正式通过 |
| G01—G09 | 0/9 正式通过 |
| 实验扩展及模拟钱包构建 | NOT_RUN |
| 生产状态改变、真实签名、链上广播 | 未实施 |
| 最终实验发布 | BLOCKED |

首个可执行闭环：P01 来源与许可锁定 → P02 独立实验包准备 → P03 本地 Mock 状态机。通过后才进入扩展和控制台增量集成。

本手册不声称已经获取、编译或测试 TronLink 官方源码；不将公开源码可读性等同于复用授权，也不将模拟批准等同于真实钱包 Owner 或 DeviceApproval 授权。
