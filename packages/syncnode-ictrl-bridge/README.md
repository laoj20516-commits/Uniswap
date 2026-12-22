# SyncNode iCTRL Bridge — 可运行离线验证工程

**范围：** 本工程提供 Node.js 编排状态机、授权/时效/nonce 校验、导航结果检查、模拟 iCTRL 适配器、真实适配器接口和离线测试。**没有接入或声称实现 iCTRL 官方 API、真实 iPhone 控制、TronLink Keystore 导出、密钥传输、KeyVault 或链上交易。**

## 运行

要求 Node.js >=20；不依赖 npm 下载包。

```bash
npm test
npm run smoke
npm start
```

开发服务器仅绑定 `127.0.0.1:8794`，默认模拟模式，不能暴露到公网。

## RealIctrlAdapter 注入（可验证）

通过 **verified manifest** 注入，禁止静默把 Mock 升级为 REAL：

```powershell
# 1) 复制 fixtures/verified-manifest.TEMPLATE.json 并填写（真机核对后才设 realDeviceVerified:true）
# 2) 绑定 statusModule+navigateModule，或 httpBaseUrl（Runner；拒绝 MOCK_ONLY；loopback 需 allowLoopback）
$env:SYNCNODE_ICTRL_VERIFIED_MANIFEST = '<filled-manifest.json>'
npm run inject:real
$env:SYNCNODE_ICTRL_REQUIRE_REAL = '1'
npm start
```

`RealIctrlAdapter` 合同：

- `status(deviceId)` → `{ready:true,deviceId}`
- `navigate({deviceId,step,taskId,planHash})` → 经真实界面验证的 `{ok:true,deviceId,step}`

不得凭空编造官方 URL。导航只到 Keystore 入口，**不读/导出/上传助记词或私钥**。详见上游文档 `R5.45-ICTRL-BRIDGE.zh.md`。

## 本仓位置

`packages/syncnode-ictrl-bridge/`（自 `SyncNode-iCTRL-Bridge` 预览入库）。

开发服务器在保留 `/tasks` 的同时，提供 R5.45 合同端点（`/session`、`/activateApp`、`/snapshot`、`/find`、`/tap`），全部标记 **`MOCK_ONLY`**。

```powershell
Set-Location D:\my-uniswap-interface-main\packages\syncnode-ictrl-bridge
npm test
npm run smoke
npm start
# 另开终端，仅 mock 联调：
$env:SYNCNODE_ICTRL_BASE_URL='http://127.0.0.1:8794'
Set-Location ..\syncnode-v2.4
npm run r545:ictrl-preflight
```

## 验收

本地测试通过不代表真实 iPhone 成功。真机验收必须记录每一步设备响应、界面确认和跨网连接证据。生产需补充服务端持久化 nonce、防重放、认证与审计。详见 `docs/集成说明.md`。
