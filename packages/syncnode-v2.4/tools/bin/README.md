# tools/bin

此目录可用于存放手动放置的二进制文件（如 Appium 封装程序、平台实用工具等）。

通过以下命令，可将指定的 npm 命令行工具（如 `wallet-cli`、`tronlink`）安装至 `../node_modules/.bin` 目录：

```powershell
npm run tools:install
```

请勿在此处存放 ADMIN_TOKEN、KeyVault 文件或 V3 格式的密钥库（keystore）文件。
