# 10 安全不变量（自述 + 证据索引；未经独立复核）

| 不变量 | 状态（REPORTED） | 证据 |
| --- | --- | --- |
| K04 / depositReady 生产语义不变 | UNCHANGED | `07/…/ST01-scope-proof…`：自 Batch02 前起 `server/`、`web/` 无任何文件变化（仅 `test-v25/` 4 改 1 增） |
| 运行栈未修改 / 未部署 | RUNNING_STACK_MODIFIED=false | 本分支所有运行均为独立进程 + 临时目录 |
| 遗留绑定 DEFAULT_DENY，不自动迁移，不继承他设备批准 | 实验评估器实现（AE02/AE10 等）；生产 A 族未实现 | `src/p14` + AE01–AE12；A 族 3 项业务失败保留 |
| 批准证据缺失/截断/篡改/来源不可验证 → 严格拒绝 | 实验评估器 | AE01–AE04，变异 8/8 |
| 拒绝类机制（orphan / revoked / cross-account / unpaired / sibling / id 校验）不被放宽 | 7 个拒绝测试 + 变异 7/7 | AR03 |
| 过期批准仍被拒绝（Batch03 B03-02 改的是测试时间输入） | 期望错误码 `DEVICE_APPROVAL_REJECTED` 未变；同一计划结构下的有效绑定通过，故拒绝只能源于过期 | 见 `B03-SOURCE-CHANGES.patch.txt`；BS03 tick-skew 证据 |
| 敏感数据泄漏检查未降级 | 仍检测独立的 Tron 42-hex 地址令牌；仅不再把 64-hex deviceId 内的偶然窗口误判 | BS01/BS02 + 变异 B1–B3 |
| 不使用真实凭证 / 真实 V3 / 真实钱包 | 全部为合成数据；DC 页面无凭证输入（DC07） | `src/p15`, `web/fixtures` |
| 正式标志全部 false | DEVICE_TRUST_VERIFIED / DEVICE_APPROVAL_ISSUED / REAL_WALLET_V3_IMPORT_ALLOWED / BROADCAST_ENABLED / PRODUCTION_E2E_SUCCESS = false | `STATUS.json` |
| 无"捕获并忽略"、无自动重试、无跳过 | 见 BS12 | `acceptance/BS12-*.txt` |

局限：以上为作者自查；"拒绝机制没有被削弱"的结论依赖变异测试覆盖范围（7 个拒绝用例 + AE/DC 变异），不是形式化证明。
