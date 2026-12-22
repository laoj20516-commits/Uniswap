# SyncNode V2.4 + V2.5 — TRON Delegated Execution

**分支目标：** Nile 上 **TRC20 USDT Approve + Independent Signer** 委托执行。  
**明确不依赖：** V3 Keystore 导出、Owner 私钥恢复、Owner KeyVault、账户权限改写、Active #3、iCTRL。  
**不宣称：** `PRODUCTION_E2E_SUCCESS`、首次链上授权免持有人确认、永久不可撤销授权。

Passkey = 身份；TRC20 Approve = 链上支出；Independent Signer = 独立签名。三者不可互换。

策略引擎是 **服务端约束**，普通 `approve` **不会**在合约层限制收款地址、次数或有效期。

## 接口

- `GET /api/v25/delegated/status`
- `POST /api/v25/delegated/plan`（需 Owner 会话）
- `POST /api/v25/delegated/plan/:id/confirm`
- `POST /api/v25/delegated/plan/:id/approve-evidence`（txid + allowance 回读）
- `POST /api/v25/delegated/plan/:id/execute-preview`（dry-run，默认不广播）
- `POST /api/v25/delegated/plan/:id/stop`

## 验证

```powershell
cd packages\syncnode-v2.4
npm run r567:test
```

官方依据：TRON developers · TronWeb · wallet-cli · tronwallet-adapter · TronLink docs · Nile TRONSCAN。
