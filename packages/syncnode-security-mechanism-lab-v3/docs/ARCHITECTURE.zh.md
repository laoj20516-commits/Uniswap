# SMV Lab v3.0 — 架构与基础设施

## 六层独立运行与验收矩阵

| 技术层 | 运行环境 | 验证项目 | 发布门禁 |
| --- | --- | --- | --- |
| L01 浏览器层 | 浏览器及适用构建环境 | V01—V03 | G06 |
| L02 系统层 | Android VM、适用 Apple 环境 | V04—V06 | G07 |
| L03 密码学层 | Windows、WSL、Docker | V07—V08 | G08 |
| L04 身份层 | 浏览器、实验认证器 | V09—V12 | G09 |
| L05 权限层 | 独立 OPA 服务 | V13—V14 | G10 |
| L06 验证层 | TLA+、Playwright、测试服务 | V15—V18 | G11 |

任意一层失败、缺依赖或证据不完整 → **不得**自动记为通过。

## M01—M12 公共基础设施

| 编号 | 模块 | 功能 |
| --- | --- | --- |
| M01 | Source Manager | 上游源码及版本管理 |
| M02 | Environment Manager | 独立实验环境管理 |
| M03 | Experiment Engine | 实验任务执行 |
| M04 | Fault Injection | 受控故障注入 |
| M05 | Synthetic Event Engine | 合成异常事件 |
| M06 | Security Monitor | 安全状态监控 |
| M07 | Policy Engine | 独立策略判断 |
| M08 | Experimental KeyVault | 实验密钥管理 |
| M09 | Evidence Center | 独立证据采集 |
| M10 | State Recovery | 状态持久化及故障恢复 |
| M11 | Verification Engine | 安全不变量验证 |
| M12 | Release Center | 测试、验收及发布管理 |

目录占位（实施时填充，当前空壳）：`layers/L01`…`L06`、`infra/M01`…`M12`。

## 四队协作

| 团队 | 职责 |
| --- | --- |
| Red | 合成异常输入、受控故障 |
| Blue | 安全检测、策略阻断 |
| Purple | 对抗回归、跨层证据关联 |
| White | 实验审批、环境隔离、独立验收 |

## 上游集成阶段 P01—P16

P01 筛选 → P02 获取 → P03 Commit 固定 → P04 许可证 → P05 供应链 → P06 独立编译 → P07 原生测试 → P08 接口适配 → P09 六层集成 → P10 M01—M12 → P11 四队 → P12 V01—V18 → P13 INV 形式化 → P14 多环境 → P15 回归复核 → P16 打包发布。

**当前仅允许推进 P01—P07（MS01）。**
