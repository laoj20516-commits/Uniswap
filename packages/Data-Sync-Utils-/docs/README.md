# Docs index

仓库文档入口。边界：描述代码、脚本与本地/CI 门禁；**不表示** Mainnet 已部署。Sepolia 测试网已完成一次完整部署与治理移交，见 [runbooks/sepolia-deployment-record.md](runbooks/sepolia-deployment-record.md)。

## Start here

| Doc | Use when |
| --- | --- |
| [../README.md](../README.md) | 安装、本地验证、命令门面 |
| [contracts.md](contracts.md) | 模块化（工厂/Proxy/可插拔实现）、ERC-1967/UUPS、生命周期与角色策略 |
| [CONTRACT_SYSTEM_GOAL.md](CONTRACT_SYSTEM_GOAL.md) | 最终验收规格（ops / registry / DataNode-first / initializeV2） |
| [../Data Sync Utils 项目架构.md](../Data%20Sync%20Utils%20项目架构.md) | 系统拓扑、工具链、覆盖率与发布结论 |
| [../security/internal-security-assessment.md](../security/internal-security-assessment.md) | 内部安全评估与残余风险 |

## Runbooks — Sepolia / governance

| Doc | Use when |
| --- | --- |
| [runbooks/sepolia-env-checklist.md](runbooks/sepolia-env-checklist.md) | `.env` 与命令序列；**§0** 本地 vs 操作员缺口；**§F** 三类生产禁区；**§H1** 默认 bootstrap PowerShell |
| [runbooks/sepolia-safe-and-timelock.md](runbooks/sepolia-safe-and-timelock.md) | 外部 Safe → Timelock；含新部署 checklist |
| [runbooks/sepolia-deployment-record.md](runbooks/sepolia-deployment-record.md) | Sepolia 实际部署记录：地址（含 Etherscan `#code`）、交易、问题根因、移交后 `governance:execute:sepolia` 流程、Safe 多签注意事项 |
| [runbooks/sepolia-release-r2.md](runbooks/sepolia-release-r2.md) | Sepolia r2 新版本发布清单（操作员签名执行）：新 Timelock、CREATE2 Factory、源码验证、CREATE2 预测、DataNode→V2→V3 治理演练；r1 原样保留 |
| [runbooks/governance-bootstrap.md](runbooks/governance-bootstrap.md) | bootstrap vs Timelock-only、handoff、encode |
| [runbooks/canary-upgrade.md](runbooks/canary-upgrade.md) | 单节点 `proxyUpgradeTarget` |
| [runbooks/etherscan-proxy-abi.md](runbooks/etherscan-proxy-abi.md) | 实现源码验证 + Proxy↔Impl ABI（显示 `sync` 等）；含 Sepolia 已验证地址表 |

## Runbooks — local / ops / release

| Doc | Use when |
| --- | --- |
| [runbooks/local-node-sessions.md](runbooks/local-node-sessions.md) | createNode 会话检查点 |
| [runbooks/local-ops-logs.md](runbooks/local-ops-logs.md) | `logs/` 清理边界 |
| [runbooks/monitoring.md](runbooks/monitoring.md) | `yarn ops:*` 只读监控 |
| [runbooks/emergency-response.md](runbooks/emergency-response.md) | 暂停/救援 unsigned plan |
| [runbooks/release-and-audit.md](runbooks/release-and-audit.md) | 发布证据包与 `audit:package` |

## CI

[`.github/workflows/README.md`](../.github/workflows/README.md) — `quality.yml`（子集）vs 本地 `yarn test:all` / `verify:lifecycle`；含 `governance-plan.yml`。

## Do not use for production paths

- `scripts/legacy/*`（需显式 `ALLOW_LEGACY_SCRIPTS`）
- Foundry `script/Deploy.s.sol` 作为生产部署（仅本地 `31337` DataNode-first 镜像；公共链用 Hardhat `scripts/deploy.ts`）
- 仓库内 `governance/sepolia.json` 占位地址直接写链（先 `yarn governance:sync-sepolia-config`）
