# S01—S14 运行环境安全与权限隔离

S01—S03（非 Root、最小 Capabilities、NoNewPrivileges）与 Android Root Lab（UID 0）**不矛盾**：必须划分不同执行环境。

## 运行区域权限

| 运行区域 | 权限要求 |
| --- | --- |
| Windows 控制中心 | 最小必要权限 |
| 普通 Docker 服务 | 非 Root |
| 实验任务调度器 | 非 Root |
| OPA 策略服务 | 独立低权限 |
| Android Root Lab | **隔离环境内**验证系统级权限 |
| 实验钱包 | 普通应用权限 |
| 审计与证据服务 | 独立受限权限 |

**强制：** 实验设备 Root 权限不得传递至控制中心、业务任务或生产钱包。

## S01—S14 编号（冻结；实现 MS02+）

| 编号 | 要求（摘要） |
| --- | --- |
| S01 | 控制面 / 调度器非 Root |
| S02 | 容器最小 Capabilities |
| S03 | NoNewPrivileges |
| S04 | 网络命名空间隔离 |
| S05 | 实验与生产数据路径分离 |
| S06 | 密钥材料不进日志 |
| S07 | 证据存储独立 ACL |
| S08 | 供应链制品只读挂载 |
| S09 | 跨层调用默认拒绝 |
| S10 | 故障注入不得提升权限 |
| S11 | Android Root Lab 气隙 / 独立镜像 |
| S12 | Apple 验收须按真实硬件/适用 macOS 分别出证 |
| S13 | Docker ≠ iOS；XNU ≠ 完整 iOS |
| S14 | 审计完整性（SHA-256）可复核 |

## Apple 平台特别说明

- 适用 **macOS** 构建/研究环境不足以单独宣称 iOS 安全机制已验证。  
- 部分 iOS 机制需要**真实硬件**。  
- XNU 源码、Docker、Simulator **均不能单独替代**这些验收。
