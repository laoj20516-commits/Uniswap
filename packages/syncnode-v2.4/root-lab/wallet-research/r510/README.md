# SyncNode R5.10 所有者身份验证

运行一次真正的授权备份检查。如果没有备份，则不会运行解密。地址不匹配时，状态保持为 `STOPPED`。`ADDRESS_MATCHED` 不会启动电话验证、Passkey PRF、KeyVault 或 Nile。

```powershell

npm.cmd run check

```
