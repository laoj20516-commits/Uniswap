# SyncNode R5.6 钱包 A 迁移门

检查钱包 A (`TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`) 的已授权 V3 备份，该备份的 `decryptKeystore` 路径已冻结。声明地址或派生地址不是 A 的备份将被拒绝。匹配的所有者质询仍然不会写入所有者密钥库：初始化将停留在现有的显式迁移上，这需要设备批准和密码 PRF。Nile 不会被广播。

持有者提供的文件（如果尚未被 `V25_CONFIG` 指定）仅从以下位置读取：

`%LOCALAPPDATA%\SyncNodeTron\owner-a\authorized-backup.json`

`%LOCALAPPDATA%\SyncNodeTron\owner-a\authorized-backup.password`

这两个文件必须位于存储库之外，并且仅供此帐户访问。密码文件是预配置的凭据，而不是粘贴到聊天中的值。

R5.3、R5.4 和 R5.5 的报告并非由本模块生成。

```powershell

npm.cmd test

npm.cmd run demo

```
