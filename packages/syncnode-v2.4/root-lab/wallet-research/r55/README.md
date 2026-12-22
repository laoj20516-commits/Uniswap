# SyncNode R5.5 授权迁移检查

检查现有授权的 V3 备份路径是否与钱包 A (`TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`) 一致。

生成的 V3 密钥库使用冻结的 `decryptKeystore` 路径进行解密，并与 A 进行比较。不会读取 TronLink 或 imToken 的私有文件。如果未配置授权备份，则所有者密钥库保持未初始化状态。服务器无关签名者是一个单独的密钥，创建在临时目录中，之后会被删除。不会广播 Nile。

钱包 A 的 `addressVerified` 保持为 `false`。

R5.3 和 R5.4 的证据保存在 `../r53/out/` 目录中。此模块仅写入 `out/migration-report.json` 文件。

需要 Node.js 22 或更高版本。从此目录运行：

```powershell

npm.cmd test

npm.cmd run demo

```
