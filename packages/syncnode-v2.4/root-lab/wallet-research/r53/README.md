# SyncNode R5.3 自建钱包实验室

独立研究模块。它会在内存中创建一个测试钱包，使用 PBKDF2-SHA256 和 AES-256-GCM 对其进行加密，并检查已知的测试密码是否可以恢复相同的测试密钥。

它不会读取 TronLink、imToken 或任何其他应用程序的文件。自建密钥会与现有的 TRON 地址派生和所有者密钥库 `deriveVaultOwner` 进行比对。`testAddressVerified` 会记录测试地址匹配。对于真实钱包 A，`addressVerified` 保持为 `false`。

需要 Node.js 22 或更高版本。从此目录运行：

```powershell

npm.cmd test

npm.cmd run demo

```

`npm.cmd run demo` 会写入 `out/test-wallet.json` 和 `out/compatibility-report.json`。私钥不会被写入。

## 格式和生产边界 (2026-11-10)

R5.3 仅使用 PBKDF2-HMAC-SHA256，迭代次数为 210000 次，密钥长度为 32 字节，盐值为 16 字节，初始化向量 (IV) 为 12 字节，认证标签为 16 字节 AES-256-GCM。密码为长度不超过 1024 字节的非空 UTF-8 字符串；加密的 PKCS8 数据长度限制为 1024 字节。在进行密钥派生函数 (KDF) 之前，会检查参数和规范的 base64 编码。身份验证必须在返回明文之前完成。无论成功还是失败，临时密钥/明文缓冲区都会被清除。JavaScript 字符串和原生 KeyObject 对象不保证可擦除。

此格式并非 V3 版本。生产环境 V3 迁移使用冻结的 tl-keyring-match-verify.cjs 解密密钥库，并采用提供的 kdfparams、MAC 验证和 AES-128-CTR 加密。生产工作进程在创建 Vault 信封之前，会根据钱包 A 验证派生地址。此处未使用 R5.3 算法。

当前的生产流程是：首先进行单独的首次迁移（设备授权 + WebAuthn/PRF + 加密用户上传 + 身份/挑战/Vault 读取检查），然后进行全新的完整工作流授权。explicitMigration 拒绝使用旧的 importAndSign 初始化路径。R5.3 不会初始化 Owner KeyVault 或授权该工作流。

运行仅加密测试，无需生成实验室授权：node --test test/format.test.mjs。请勿将研究演示或其测试任务的批准作为真实 V2.4 设备授权、真实 PRF、真实钱包 A 恢复或 Nile 执行的证据。现有的输出报告是历史数据，不会被这些测试覆盖。
