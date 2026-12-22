# SyncNode R5.8 真实所有者迁移执行

读取钱包 A 的已授权 V3 备份，并仅记录此过程实际执行的操作。缺失的备份将保持 `NOT_STARTED` 状态，并显示 `KEY_SOURCE_NOT_CONFIGURED` 状态。手机授权、Passkey PRF、所有者密钥库和 Nile 均不执行。实验室结果不计入统计。

备份文件保留在存储库之外：

`%LOCALAPPDATA%\SyncNodeTron\owner-a\authorized-backup.json`

`%LOCALAPPDATA%\SyncNodeTron\owner-a\authorized-backup.password`

```powershell

npm.cmd test

npm.cmd run demo

```
