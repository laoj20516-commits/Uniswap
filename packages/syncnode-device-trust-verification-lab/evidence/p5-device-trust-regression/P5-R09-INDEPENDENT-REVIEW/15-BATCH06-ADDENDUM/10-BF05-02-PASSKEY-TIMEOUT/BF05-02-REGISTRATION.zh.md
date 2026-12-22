# BF05-02 — passkey-probe `#status` 5 s 断言超时(正式登记;REPORTED)

| 字段 | 值 |
| --- | --- |
| 测试 | `should only serve the public host and origin, and run the page end to end in a browser`(`packages/syncnode-v2.4/test-v25/passkey-probe.test.mjs`) |
| 现象 | Playwright `expect(page.locator('#status')).toContainText('probe-test.json')`(默认 5 s 断言超时)失败 |
| 出现次数 | 1 |
| 根因 | **UNKNOWN** |
| 是否"首次导航"类共同原因 | **未确认**(浏览器首次导航共因在 Batch05 已为 `INSUFFICIENT_DATA`;不因此类推) |
| 状态 | `DIAGNOSTICS_IMPLEMENTED_NOT_REPRODUCED`(原为 `DIAGNOSTICS_PENDING`) |
| 约束 | **不得**通过延长断言超时、重试、改原断言"修复";`#status` 断言文本与超时**未改动** |

## 已接入(统一 helper `failure-diagnostics.mjs`;失败/超时才输出,通过静默)

- 阶段:`setup-and-server-checks / chromium-launch / context-and-page-setup / first-navigation / register / assert-1 / assert-2 / wallet / finish-save`;失败时给出当前阶段与已运行时长。
- 导航状态:`navStart('first-navigation')`(起始时间、空闲内存、node/chrome 进程数);`framenavigated`(路径)。
- 页面生命周期:`watchPage`(close / crash / pageerror[脱敏] / 慢请求>1 s);`watchBrowser`(disconnected)。
- 资源加载错误:`request-failed`(路径[脱敏]、errorText、是否导航请求)。
- 服务器侧:`watchServer(server,'probe-http')`(请求/连接/clientError)——区分"请求没到服务器"与"服务器已处理但页面未更新"。
- 断言失败信息:node:test 抛出的原始错误(含 Playwright 断言消息,脱敏)。
- 事件循环滞后与主机状态同 BF05-01。

## 验证(受控,非复现)

`B06-bf05-01-02-controlled-failure-check.json`(BF05-02 项):通过运行 0 条诊断行;受控失败恰 1 条,九个阶段耗时、导航起点样本、服务器事件均在,无 token 样串。受控失败≠原故障复现。
