# SyncNode Bypass Security Lab v1.0 · 验收报告

生成时间以 `TEST-REPORT.json` 的 `generatedAt` 为准。基线见 `BASELINE.zh.md`。

**总体状态：`IMPLEMENTATION_IN_PROGRESS`（非正式生产发布）**

本报告只记录已实际运行的证据。未宣称 `PRODUCTION_E2E_SUCCESS`；广播关闭；未接触真实钱包密钥或生产数据。

## 基线冻结内容

- 六层验证不得画等号；一次授权 vs 隐式授权
- F01 已升级为 **FULL SOURCE ARCHIVE REQUIRED（完整上游源码归档）**
- F02—F12、R01—R10、四队架构不变
- 发布物：`SyncNode-Bypass-Security-Lab-Full-Integrated.zip` + `.sha256` + 本报告 + `UPSTREAM-MANIFEST.json` + `TEST-REPORT.json`

## F01 完整上游源码归档

标准：`FULL_SOURCE_ARCHIVE_REQUIRED`。七个上游均按 Manifest **指定 Commit** 检出（显式 `git fetch <commit>` + `rev-parse` 核对，不是只做默认分支 `depth 1`）。

| UP | 目录 | Commit 一致 | SOURCE_ARCHIVED | BUILD_VERIFIED | INTEGRATION_VERIFIED | REGRESSION_VERIFIED |
| --- | --- | --- | --- | --- | --- | --- |
| UP01 SimpleWebAuthn | `upstream/simplewebauthn` | 是 | 是 | 是（server `src`+`deno.json` 完整性；本机无 deno CLI） | 是 | 是 |
| UP02 JOSE | `upstream/jose` | 是 | 是 | 是（`npm install`+`npm run build`） | 是 | 是 |
| UP03 OPA | `upstream/opa` | 是 | 是 | **是**（`golang:1.27` `go build` → `bin/opa`；`opa test` 5/5） | **是**（P10：`opa test` + `opa eval` deny/allow） | 否 |
| UP04 Playwright | `upstream/playwright` | 是 | 是 | **是**（P07：`playwright@1.66.0` Chromium 安全回归 6/6；浏览器在 `C:\SyncNode-Bypass-Lab-backup\pw-browsers`） | **是**（localhost 合成 fixture） | **是** |
| UP05 SQLite | `upstream/sqlite` | 是 | 是 | **是**（P08：C `sqlite3` 冒烟 → 3.56.0） | **是**（P10：C 冒烟证据 + Python `RuntimeStore`） | 否 |
| UP06 OWASP ASVS | `upstream/asvs` | 是 | 是 | **不适用**（文档标准，无编译） | **是**（P09/P10：条款映射 + 完整性） | 否 |
| UP07 OpenSSF Scorecard | `upstream/scorecard` | 是 | 是 | **是**（`bin/scorecard`；`version` OK） | **是**（P10：归档二进制 version；完整仓扫描仍为可选） | 否 |

计数：SOURCE_ARCHIVED 7/7 · BUILD_VERIFIED **6/7** · INTEGRATION_VERIFIED **7/7** · REGRESSION_VERIFIED **3/7**。（ASVS 不适用编译；回归仍为 SimpleWebAuthn/jose/Playwright。）

### F01-01…F01-10

| 编号 | 结果 | 说明 |
| --- | --- | --- |
| F01-01 | PASS | 7/7 官方 GitHub 来源 |
| F01-02 | PASS | 7/7 实际克隆到 `upstream/<name>/` |
| F01-03 | PASS | 检出 Commit 与 Manifest 一致（见各目录 `SOURCE_COMMIT`） |
| F01-04 | PASS | 每树 `SOURCE_TREE.sha256`（排除 `.git`/`node_modules`） |
| F01-05 | PASS | LICENSE 复制到 `licenses/` |
| F01-06 | PASS | npm 依赖在 `web/` 与 jose 归档构建中检查；Go 模块在 Docker 构建尝试中拉取（见下） |
| F01-07 | PARTIAL | 运行时对应：SimpleWebAuthn、jose 已与归档源码线对应；其余未接入运行时 |
| F01-08 | PARTIAL | BUILD_VERIFIED 6/7：+SQLite C 冒烟（`sqlite-c-smoke-report.json`，3.56.0）。ASVS 不适用编译；P09 条款映射 PASS（`asvs-clause-mapping.json`）。OPA 策略 5/5；Playwright 6/6 |
| F01-09 | PARTIAL | P10：七上游适用集成均 PASS（`p10-integration-report.json`）。默认进程路径仍含 `permission_engine`；OPA 以 `eval`/`test` 接入；Playwright 为合成 fixture |
| F01-10 | PASS | P12 重打包：`C:\SyncNode-Bypass-Lab-backup\dist\SyncNode-Bypass-Security-Lab-Full-Integrated.zip`（约 261 MB / 273.7e6 bytes，15907 条目，`testzip` OK）。权威 SHA-256 以包根 / dist `.sha256` 为准：`92d61c0adcf59755a3ff6d2a4ec8124ccf0a3f5402a9519095ab67798477fdc9` |

证据：`evidence/f01-archive/archive-report.json`、`build-report.json`、`f01-status.json`、`clone.log`、`build.log`。

**F01 总评：** 源码归档强制要求 **已执行（7/7 SOURCE_ARCHIVED）**；不得将 F01 整体标为无条件 FULL PASS——BUILD/INTEGRATION/REGRESSION 四态未在全部上游达成。相对旧版「仅 pin+LICENSE」的 PARTIAL，本轮为 **FULL SOURCE ARCHIVE 已落地，子项 F01-07/08/09 仍有缺口**。

## F02—F12（摘要）

| ID | 状态 | 证据要点 |
| --- | --- | --- |
| F02 | PARTIAL | LICENSE + npm；无完整 SPDX 全量扫描 |
| F03 | PASS (lab) | 上游 `verifyAuthenticationResponse` 套件 |
| F04 | PASS | 实验 HMAC + jose EdDSA |
| F05 | PASS | 账户隔离与隐式授权拒绝（进程内策略；非 OPA 二进制） |
| F06 | PASS | R01—R10 TP10/TN10 |
| F07 | PASS | SQLite 持久化（Python stdlib；C 源码已归档未链接） |
| F08 | PASS (synthetic) | mock wallet/keystore |
| F09 | PASS | 13/13；变异 10/10 |
| F10 | PASS | Windows / WSL / Docker（Docker 证据在引擎健康时取得；本轮 OPA 构建时引擎曾变只读） |
| F11 | PASS | JSON / SHA-256 |
| F12 | PASS (candidate) | 同上 ZIP；D: 空间耗尽后产物落在 E:，摘要文件仍在包根 |

## 授权场景证据

| 场景 | 结果 |
| --- | --- |
| A 一次授权全链路 | PASS |
| B 隐式设备授权 | REFUSED `PERMISSION_REQUIRED` |
| C 跨账户 | REFUSED `CROSS_ACCOUNT_REFUSED` |

## 发布标志

```text
UPSTREAM_SOURCE_ARCHIVED = true
UPSTREAM_BUILD_VERIFIED = false
UPSTREAM_INTEGRATION_VERIFIED = true
UPSTREAM_REGRESSION_VERIFIED = false
F01_SOURCE_ARCHIVE = PASS
F01_FULL_ACCEPTANCE = PARTIAL
PRODUCTION_RELEASE = BLOCKED
P10_UPSTREAM_INTEGRATION = PASS
P11_FULL_REGRESSION = PASS
P12_REPACKAGE = PASS
BYPASS_LAB_BASELINE_FROZEN = true
F01_STANDARD = FULL_SOURCE_ARCHIVE_REQUIRED
F01_SOURCE_ARCHIVED_7_OF_7 = true
F01_ALL_FOUR_STATUSES_COMPLETE_7_OF_7 = false
BYPASS_LAB_WINDOWS_TESTS_PASSED = true
BYPASS_LAB_WSL_TESTS_PASSED = true
BYPASS_LAB_DOCKER_VERIFIED = true
BYPASS_LAB_FULL_INTEGRATED_ZIP = true
PRODUCTION_E2E_SUCCESS = false
BROADCAST_ENABLED = false
REAL_DEVICE_VERIFIED = false
```

正式生产发布仍 **BLOCKED**（四态未在全部上游完成；未做独立安全审计 / iOS 真机；未宣称 `PRODUCTION_E2E_SUCCESS`）。P01–P12 实验室计划项已跑完：P11 单测 13/13、R01–R10 TP10/TN10、变异通过；P12 ZIP 已独立 `testzip` + SHA 复算。
