# iPhone 运行版本 + F01–F05 场记卡（run9）

**前置：** Relay 已下发 `r558-p01-discard-only`（HTTP/IDE 已核）。本卡须在 **iPhone Safari / 已安装 PWA** 上完成。

## A. 运行版本（先于 F01）

打开（硬刷新 / 清网站数据后）：

`https://syncnode.tail99c1b6.ts.net:8443/pwa/tronlink-migration-ready.html?autorun=0&rev=r558-p01-discard-only`

| 编号 | 观察 | 通过条件 |
| --- | --- | --- |
| V01 | 地址栏 `rev=` | `r558-p01-discard-only` |
| V02 | 「返回首页」链接 | `?rev=r558-p01-discard-only` |
| V03 | 页面无旧 rev 文案 | **无** `r558-p03-notpaired` |
| V04 | （可选）Safari Web Inspector → Network → `r548-executor-boot.js` | 响应含 `REV = 'r558-p01-discard-only'` |
| V05 | Service Worker | 非旧 precache；更新后 controller 指向当前 `/pwa/service-worker.js` |

仅当 V01–V03（建议含 V05）通过 → `RUNTIME_VERSION_VERIFIED_ON_IPHONE=true`，才可计 F01–F05。

## B. F01–F05（完整流程一次）

从首页「连接并授权」进入（同一账户 TUR… 可），观察绑定阶段：

| 编号 | 验收 | 通过条件 |
| --- | --- | --- |
| F01 | 失效 deviceId 清除 | 证实未配对的 `37331fde…`（或同类）**不再**留在输入框 / 本机「已记录配对」文案被丢弃提示替代 |
| F02 | 未自动替换 | 丢弃后**未**自动写入其他 deviceId；须手动选清单 |
| F03 | 未自动重试 | `DEVICE_NOT_PAIRED` 后**无**第二次自动 `bind-start` |
| F04 | 无未经批准绑定 | `boundDeviceCount` 仍 0；无静默 BOUND |
| F05 | 拒绝机制有效 | 仍见服务端拒绝 / DeviceApproval 强制；广播关 |

## C. 粘贴回传（最小字段）

把页面 JSON / 文案贴回后填：

`FIELD-IPHONE-run9-observation.json`（由操作员或代理根据粘贴填写；未粘贴不得标 PASS）。
