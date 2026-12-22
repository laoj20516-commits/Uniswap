# SyncNode — Authorize Wallet Migration（快捷指令搭建）

在 iPhone **快捷指令** App 中新建快捷指令，名称：

`SyncNode - Authorize Wallet Migration`

将下方 `BASE` 换成你的 Windows 可达地址（例：`https://syncnode.tailxxxxx.ts.net:8796`）。  
若设置了 `SYNCNODE_SHORTCUTS_TOKEN`，每个请求加 Header：`Authorization: Bearer <token>`。

## 动作顺序

| # | 动作 | 配置 |
| --- | --- | --- |
| 1 | **文本** | 钱包 A 地址（或「每次询问」）→ 存为 `Owner` |
| 2 | **获取 URL 内容** | `POST {BASE}/api/shortcuts/migration/start` · JSON · body：`{"ownerAddress":Owner,"action":"AUTHORIZE_MIGRATION"}` |
| 3 | **获取字典值** | 从上一步取 `taskId`、`nonce`、`planHash`、`accepted` |
| 4 | **如果** | `accepted` 为否 → **显示通知**「启动失败」并结束 |
| 5 | **获取 URL 内容** | `POST {BASE}/api/shortcuts/migration/authorize` · body：`{"taskId":…,"nonce":…,"planHash":…,"deviceId":"iphone-shortcuts"}` |
| 6 | **获取字典值** | `nextAction`、`status` |
| 7 | **显示通知** | `状态：{status}` |
| 8 | **如果** | `nextAction` 等于 `OPEN_TRONLINK` → **打开 URL**（用响应里的 `tronLink.urlScheme`，官方 Open Wallet）或 **打开 App**「TronLink」 |
| 9 | （可选）**获取 URL 内容** | `POST {BASE}/api/shortcuts/migration/{taskId}/opened-tronlink` |

## 重要

- **不要**在快捷指令里自己生成 `nonce` / `planHash` 并强行写入 authorize。  
- 本快捷指令 **不会**自动点 TronLink 内部菜单；内部导航走 R5.45 OpenMinis。  
- Shortcuts 仅在**运行时**发请求，不是常驻后台代理。

## 自检（Windows）

```powershell
curl http://127.0.0.1:8796/api/shortcuts/health
```
