# A01—A16 Android 系统安全研究子模块（L02）

隶属 **L02 操作系统层**，不改变六层核心架构。使用真实系统组件验证安全机制，**禁止**读取真实钱包私有数据或绕过账户授权。

| 编号 | 技术 | 验证目标 |
| --- | --- | --- |
| A01 | AOSP userdebug | 接近正式系统的安全测试 |
| A02 | AOSP eng | 系统工程研究 |
| A03 | Root | 超级用户权限边界 |
| A04 | UID 0 | 进程身份验证 |
| A05 | GID 0 | 用户组身份验证 |
| A06 | Linux Kernel | 内核安全机制 |
| A07 | Capabilities | 最小权限验证 |
| A08 | SELinux | 强制访问控制 |
| A09 | APP Sandbox | 应用隔离 |
| A10 | Verified Boot | 启动完整性 |
| A11 | Android Keystore | 实验密钥保护 |
| A12 | StrongBox | 硬件密钥安全 |
| A13 | Play Integrity | 设备完整性 |
| A14 | ADB | 已授权实验设备管理 |
| A15 | Appium | 实验 APP 自动化测试 |
| A16 | UIAutomator | 实验界面回归测试 |

目录：`layers/L02-operating-system/android-root-lab/`（占位；MS02+ 实施）。

**权限隔离：** Root / UID0 仅在隔离 Android 实验环境内验证，**不得**传递到 Windows 控制中心、业务任务或生产钱包（见 [RUNTIME-PRIVILEGE-ISOLATION.zh.md](./RUNTIME-PRIVILEGE-ISOLATION.zh.md)）。
