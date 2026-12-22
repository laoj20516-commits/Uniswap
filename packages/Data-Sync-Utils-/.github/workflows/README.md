# CI 工作流程说明

## Quality Gate (`quality.yml`)

在 `main`、`master`、`develop` 推送以及所有 Pull Request 上运行。三个独立 job
分别执行：

1. Hardhat 质量门禁：生产依赖审计、轻量密钥扫描、ESLint、TypeScript、
   Solhint、编译、测试、覆盖率和存储布局检查。
2. Foundry：通过 `scripts/ci/install-foundry.sh` 安装（重试 + attestation 504 时
   `--force` 回退），再跑 lint、build、test 和 coverage。
3. 静态安全：Slither、Semgrep 和 Gitleaks（同样使用弹性 Foundry 安装）。

这是 **CI 子集**：跑 `yarn test`（fork 用例 pending），**不**跑 `yarn test:all`、
`yarn verify:lifecycle` 或 `yarn local:drill`。发布前请在本地补全这些命令。

静态扫描器使用固定 CLI 版本，Semgrep 只读取仓库内的 `.semgrep.yml`，不会在运行时
下载 Registry 规则。Gitleaks 直接下载 Linux CLI 并校验官方 release checksum；不使用
第三方 scanner action。

扫描结果同时写入 JSON 和 SARIF，并作为 `static-security-reports` artifact 保留 30 天。
扫描步骤允许先上传失败报告，最后的恢复步骤再令 job 失败，因此失败不会被 artifact
上传的 `if: always()` 掩盖。若安装阶段未产生报告目录，上传使用 `if-no-files-found: warn`
避免掩盖真实 scanner 失败。Hardhat job 的依赖审计 JSON 随 `hardhat-reports` 保留
14 天。

## Nightly Security (`nightly-security.yml`)

每天 UTC 02:17 运行，也可手动触发：

- 10,000 次 fuzz、1,000 次 invariant run（depth 100）。
- 配置了 `MAINNET_RPC_URL` 时执行固定区块的 Foundry Mainnet fork 测试。
- 依赖审计两步：`audit:prod`（仅生产依赖，high 及以上失败）和 `audit:all`（含 dev 依赖，
  moderate 及以上失败，low 只放行 `security/dependency-audit-allowlist.json` 里的 GHSA）。
  两份 JSON（`dependency-audit.json` / `dependency-audit-all.json`）同一个 artifact 保留 30 天；
  即使审计失败也先上传报告，再恢复失败状态，任一审计失败 job 即失败。

## Governance Plan (`governance-plan.yml`)

验证治理拓扑并生成 Timelock / Safe Transaction Builder 计划产物。

- **没有**私钥、RPC 写入、deploy、schedule、execute 或 explorer verify 交易步骤。
- 适合 PR 上检查治理 JSON / 操作编码是否可生成，不替代 Sepolia 真实 handoff。

## 工具链钉扎（与 monorepo 隔离）

本仓库 **单独** 使用 `package.json` 中的：

- `engines.node` = `22.13.1`（CI 经 `setup-node` 的 `node-version-file: package.json` 读取）
- `engines.yarn` = `1.22.19`（安装依赖；CI：`corepack prepare yarn@1.22.19`）
- `packageManager` = `npm@…`（让 VS Code / Cursor 的 package.json **Run** 走 `npm run`，避免父仓 Yarn 4）

本地请用 Node `22.13.1`；装依赖用 `.\yarn.cmd install` / `node scripts/dev/run-yarn.cjs install`（Yarn classic）。跑脚本可直接 **Run** 或 `npm run <script>`。

### 自动写入本机配置（推荐）

在包根目录执行一次（任意已安装的 Node 即可）：

```powershell
cd D:\my-uniswap-interface-main\packages\Data-Sync-Utils-
node scripts/dev/sync-toolchain.cjs
```

脚本会写入：

| 文件 | 作用 |
|---|---|
| `.toolchain.local.json` | 本机 Node 路径（gitignore） |
| `.vscode/settings.json` | 集成终端自动 `PATH` + `YARN_IGNORE_PATH=1` + `npm.packageManager=npm` |
| `.vscode/tasks.json` | `hardhat node` 经 `npm run node` |
| `yarn.cmd` / `yarn.ps1` | 调用 `scripts/dev/run-yarn.cjs`，强制 classic Yarn |
| `scripts/dev/activate-toolchain.cjs` | 已有终端：`--export pwsh` 后 `Invoke-Expression` |

package.json 的 **Run** 应走 `npm run …`（本包 `packageManager` 为 npm）。装依赖仍用 Yarn classic：

```powershell
Invoke-Expression (node scripts/dev/activate-toolchain.cjs --export pwsh)
node -v
.\yarn.cmd -v
.\yarn.cmd install --frozen-lockfile
npm run node
```

Node 不在默认路径时：复制 `.toolchain.local.json.example` → `.toolchain.local.json`，设置 `windowsNodeHome` 后再跑 `sync-toolchain.cjs`。

## 本地复现

Node 检查：

```bash
# 确认 node -v → v22.13.1，yarn -v → 1.22.19
corepack enable
yarn install --frozen-lockfile
yarn audit:prod
yarn audit:all
yarn lint --max-warnings=0
yarn typecheck
```

完整合约门禁（超出 `quality.yml`）：

```bash
yarn test:all          # 无 archive MAINNET_RPC_URL 则 fork 步骤 FAIL
yarn verify:lifecycle
yarn local:drill       # 8545 须空闲
```

安装与 CI 相同的扫描器后运行完整静态检查：

```bash
# Foundry is required: Slither compiles this repo through forge.
pipx install slither-analyzer==0.11.3
pipx install semgrep==1.99.0
pipx inject semgrep 'setuptools==70.3.0' --force
# 安装并校验 gitleaks 8.24.2 后：
bash scripts/security/run-static-security.sh
```

固定区块 Foundry fork（需要 `MAINNET_RPC_URL`）：

```bash
yarn forge:test:mainnet-fork
```

可用 `DEPENDENCY_AUDIT_LEVEL=moderate` 提高依赖审计严格度；默认门槛为 `high`。
用 `DEPENDENCY_AUDIT_REPORT=security-reports/dependency-audit.json` 输出审计 JSON。
`DEPENDENCY_AUDIT_GROUPS`（默认 `dependencies`，可加 `devDependencies` / `optionalDependencies`）
选择审计分组；设置 `DEPENDENCY_AUDIT_ALLOWLIST` 后，未列入白名单的 low 也会失败。
只应在人工确认是假阳性后，将完整 fingerprint 加入 `.gitleaksignore`。

## Secrets

质量门禁不需要部署密钥。Nightly fork 测试只读取可选的 `MAINNET_RPC_URL`，不会在
Pull Request 上执行部署或链上写操作。
