**结论：Clash/Cursor 网络问题已基本解决。** 三次诊断里 **Agent 两次全绿、一次仅 Chat 红**，说明 AI 核心链路（含 Agent 双向流）已正常。

---

## 三次结果对比

| 轮次 | 失败项 | Agent | Chat | 首包 SSE 延迟 |
|------|--------|-------|------|----------------|
| 1 | Chat | ✅ | ❌ | **3813ms** |
| 2 | Ping | ✅ | ✅ | **1031ms** |
| 3 | Chat | ✅ | ❌ | **2156ms** |

DNS 已是真实 AWS IP（如 `3.216.131.198`），不再出现 `198.18.0.x`，说明之前的 DIRECT + DNS 修复已生效。

---

## Chat 为何仍偶发红？

Cursor 源码里 Chat 检测逻辑是：

```text
若收到 5 个 SSE 块 且 第一个块耗时 > 2000ms → 报 "buffered by a proxy"
```

也就是说：**不是真的还在走代理**，而是**首包到 AWS 超过 2 秒**就会报这个（容易误导）。  
第 2 轮首包约 1 秒 → Chat 通过；第 1、3 轮首包 2.1–3.8 秒 → Chat 失败。

Ping 同理：任一轮 **>1000ms** 就会红（第 2 轮有 1161ms），属于跨境延迟波动，不是配置错误。

---

## 实际使用

- **Agent 已稳定通过** → 对话、补全、Agent 功能应可正常使用。  
- **Chat 诊断红** → 多为跨境首包慢，**不代表 Chat 不可用**；第 2 轮已全部通过就是证明。  
- 若诊断要全绿：网络较稳时再测，或**连跑 2 次**（第二次常因连接已建立而更快）。

---

## 当前状态总结

| 项目 | 状态 |
|------|------|
| Clash 规则 DIRECT | ✅ |
| DNS 真实 IP | ✅ |
| HTTP/1.1（disableHttp2） | ✅ |
| Agent | ✅ 稳定 |
| Chat 诊断 | ⚠️ 偶发（首包 >2s） |
| 实际 AI 功能 | 应可正常使用 |

若 **Agent 绿但 Chat 面板仍发不出消息**，把具体报错贴出来，那是应用层问题，与这次网络诊断不同。若只是诊断页 Chat 偶红，可以忽略，以 Agent 和实际对话为准。cd D:\my-uniswap-interface-main; yarn patch:verge-cursor-bypass; yarn test:clash-verge-rev:vm
Patched C:\Users\Administrator\AppData\Roaming\io.github.clash-verge-rev.clash-verge-rev\verge.yaml
  Mode: Windows standalone bypass (use_default_bypass: false; single semicolon list).
  Cursor entries: api2.cursor.sh; api3.cursor.sh; api4.cursor.sh; agent.api5.cursor.sh; repo42.cursor.sh; authenticator.cursor.sh; prod.authentication.cursor.sh; marketplace.cursorapi.com; downloads.cursor.com; cursor-cdn.com; *.cursor.sh; *.cursor.com; *.cursorapi.com
Patched C:\Users\Administrator\AppData\Roaming\io.github.clash-verge-rev.clash-verge-rev\dns_config.yaml (Cursor fake-ip-filter + nameserver-policy)
Cursor settings already has cursor.general.disableHttp2: true (C:\Users\Administrator\AppData\Roaming\Cursor\User\settings.json)
  Quit Verge → run this script → start Verge → refresh 订阅 → restart Cursor.
TAP version 13
# Subtest: mihomo-runtime-from-verge (parse only)
    # Subtest: parseVergeHead extracts controller, mixed-port, secret from Verge-style header
    ok 1 - parseVergeHead extracts controller, mixed-port, secret from Verge-style header
      ---
      duration_ms: 4.2255
      ...
    # Subtest: parseVergeHeadFromText: real Verge head order (mixed-port before external-controller) + port/socks
    ok 2 - parseVergeHeadFromText: real Verge head order (mixed-port before external-controller) + port/socks
      ---
      duration_ms: 1.6755
      ...
    # Subtest: parseRootScalar strips inline YAML comments
    ok 3 - parseRootScalar strips inline YAML comments
      ---
      duration_ms: 0.5516
      ...
    # Subtest: parseVergeHeadFromText: full head YAML — external-controller 0.0.0.0:port + mixed-port
    ok 4 - parseVergeHeadFromText: full head YAML — external-controller 0.0.0.0:port + mixed-port
      ---
      duration_ms: 0.3896
      ...
    # Subtest: parseVergeHeadFromText: full head YAML — external-controller [::]:port + mixed-port
    ok 5 - parseVergeHeadFromText: full head YAML — external-controller [::]:port + mixed-port
      ---
      duration_ms: 0.3675
      ...
    # Subtest: normalizeControllerUrl maps *:port to loopback
    ok 6 - normalizeControllerUrl maps *:port to loopback
      ---
      duration_ms: 0.3521
      ...
    # Subtest: normalizeControllerUrl maps 0.0.0.0:port to loopback
    ok 7 - normalizeControllerUrl maps 0.0.0.0:port to loopback
      ---
      duration_ms: 0.2645
      ...
    # Subtest: normalizeControllerUrl maps [::]:port to loopback
    ok 8 - normalizeControllerUrl maps [::]:port to loopback
      ---
      duration_ms: 0.4749
      ...
    1..8
ok 1 - mihomo-runtime-from-verge (parse only)
  ---
  duration_ms: 11.4742
  type: 'suite'
  ...
# Subtest: Clash Verge Rev profile scripts (real vm + yaml fixture)
    # Subtest: swmqCVqEyh6Z.js: api.bilibili.com before bilibili.com DIRECT; youtubei before google.com; tiktokv.com before chrome.exe
    ok 1 - swmqCVqEyh6Z.js: api.bilibili.com before bilibili.com DIRECT; youtubei before google.com; tiktokv.com before chrome.exe
      ---
      duration_ms: 40.0409
      ...
    # Subtest: swmqCVqEyh6Z.js: dns.fallback defaults append after subscription fallback entries
    ok 2 - swmqCVqEyh6Z.js: dns.fallback defaults append after subscription fallback entries
      ---
      duration_ms: 7.7212
      ...
    # Subtest: swmqCVqEyh6Z.js: strips tls/https and bare IPs for 1.1.1.1 / 8.8.8.8 / 8.8.4.4 / 1.0.0.1 from dns lists
    ok 3 - swmqCVqEyh6Z.js: strips tls/https and bare IPs for 1.1.1.1 / 8.8.8.8 / 8.8.4.4 / 1.0.0.1 from dns lists
      ---
      duration_ms: 28.8645
      ...
    # Subtest: swmqCVqEyh6Z.js: strips 官网 placeholder (114 server or name-domain server) from proxies and all groups
    ok 4 - swmqCVqEyh6Z.js: strips 官网 placeholder (114 server or name-domain server) from proxies and all groups
      ---
      duration_ms: 7.4282
      ...
    # Subtest: swmqCVqEyh6Z.js: CURSOR_FIX_AUTO appends 自动选择 / 故障转移 as ultimate fallback
    ok 5 - swmqCVqEyh6Z.js: CURSOR_FIX_AUTO appends 自动选择 / 故障转移 as ultimate fallback
      ---
      duration_ms: 6.9398
      ...
    # Subtest: swmqCVqEyh6Z.js: CURSOR_AUTO strips AnyTLS and Tuic; url-test/fallback use gstatic probe
    ok 6 - swmqCVqEyh6Z.js: CURSOR_AUTO strips AnyTLS and Tuic; url-test/fallback use gstatic probe
      ---
      duration_ms: 7.1462
      ...
    # Subtest: swmqCVqEyh6Z.js: spotify routes to US leaf policy (not raw 故障转移 name in rule)
    ok 7 - swmqCVqEyh6Z.js: spotify routes to US leaf policy (not raw 故障转移 name in rule)
      ---
      duration_ms: 7.0624
      ...
    # Subtest: Script.js: api.bilibili.com before bilibili.com DIRECT; youtubei before google.com; tiktokv.com before chrome.exe
    ok 8 - Script.js: api.bilibili.com before bilibili.com DIRECT; youtubei before google.com; tiktokv.com before chrome.exe
      ---
      duration_ms: 16.4676
      ...
    # Subtest: Script.js: dns.fallback defaults append after subscription fallback entries
    ok 9 - Script.js: dns.fallback defaults append after subscription fallback entries
      ---
      duration_ms: 5.8997
      ...
    # Subtest: Script.js: strips tls/https and bare IPs for 1.1.1.1 / 8.8.8.8 / 8.8.4.4 / 1.0.0.1 from dns lists
    ok 10 - Script.js: strips tls/https and bare IPs for 1.1.1.1 / 8.8.8.8 / 8.8.4.4 / 1.0.0.1 from dns lists
      ---
      duration_ms: 5.7579
      ...
    # Subtest: Script.js: strips 官网 placeholder (114 server or name-domain server) from proxies and all groups
    ok 11 - Script.js: strips 官网 placeholder (114 server or name-domain server) from proxies and all groups
      ---
      duration_ms: 19.3498
      ...
    # Subtest: Script.js: CURSOR_FIX_AUTO appends 自动选择 / 故障转移 as ultimate fallback
    ok 12 - Script.js: CURSOR_FIX_AUTO appends 自动选择 / 故障转移 as ultimate fallback
      ---
      duration_ms: 5.8256
      ...
    # Subtest: Script.js: CURSOR_AUTO strips AnyTLS and Tuic; url-test/fallback use gstatic probe
    ok 13 - Script.js: CURSOR_AUTO strips AnyTLS and Tuic; url-test/fallback use gstatic probe
      ---
      duration_ms: 5.9576
      ...
    # Subtest: Script.js: spotify routes to US leaf policy (not raw 故障转移 name in rule)
    ok 14 - Script.js: spotify routes to US leaf policy (not raw 故障转移 name in rule)
      ---
      duration_ms: 4.7675
      ...
    1..14
ok 2 - Clash Verge Rev profile scripts (real vm + yaml fixture)
  ---
  duration_ms: 170.9571
  type: 'suite'
  ...
# Subtest: AppData-shaped subscription (sanitized fixture + real main)
    # Subtest: fixture exists (regenerate: yarn sanitizer:clash-verge-yaml)
    ok 1 - fixture exists (regenerate: yarn sanitizer:clash-verge-yaml)
      ---
      duration_ms: 0.6193
      ...
    # Subtest: swmqCVqEyh6Z.js: R535 fixture — full rule prepend + probe rewrite on real merge shape
    ok 2 - swmqCVqEyh6Z.js: R535 fixture — full rule prepend + probe rewrite on real merge shape
      ---
      duration_ms: 38.2448
      ...
    # Subtest: Script.js: R535 fixture — full rule prepend + probe rewrite on real merge shape
    ok 3 - Script.js: R535 fixture — full rule prepend + probe rewrite on real merge shape
      ---
      duration_ms: 35.2346
      ...
    # Subtest: optional: live %AppData% R535 yaml (unsanitized) parses and main() runs without throw
    ok 4 - optional: live %AppData% R535 yaml (unsanitized) parses and main() runs without throw
      ---
      duration_ms: 22.4388
      ...
    1..4
ok 3 - AppData-shaped subscription (sanitized fixture + real main)
  ---
  duration_ms: 97.0093
  type: 'suite'
  ...
# Subtest: sync-to-verge.cjs (node + temp dest)
    # Subtest: copies both profile scripts when --dest is set
    ok 1 - copies both profile scripts when --dest is set
      ---
      duration_ms: 449.2999
      ...
    1..1
ok 4 - sync-to-verge.cjs (node + temp dest)
  ---
  duration_ms: 449.5226
  type: 'suite'
  ...
# Subtest: sync-to-verge.ps1 (real PowerShell + temp dest)
    # Subtest: copies both profile scripts to -Dest when provided
    ok 1 - copies both profile scripts to -Dest when provided
      ---
      duration_ms: 3133.098
      ...
    1..1
ok 5 - sync-to-verge.ps1 (real PowerShell + temp dest)
  ---
  duration_ms: 3133.3326
  type: 'suite'
  ...
1..5
# tests 28
# suites 5
# pass 28
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 4425.284
进展很好：API / Ping 已全部通过，说明 Clash 规则 DIRECT 已生效。剩下的 Chat / Agent 是另一类问题。

为什么只剩 Chat / Agent 失败？
Mihomo 日志已确认 api2.cursor.sh 走 DIRECT，不是 AnyTLS 代理。但 Cursor 的流式检测仍报错：

错误	含义
Chat: buffered by a proxy
响应块间隔 ~900ms，被判定为「代理缓冲」
Agent: http2 proxy
HTTP/2 双向流在 TUN/代理环境下不兼容
根因是 Cursor 默认用 HTTP/2 做 gRPC 流式，在 TUN + 系统代理环境下即使用 DIRECT，仍可能被误判或受限。

已追加的修复（刚完成）
Cursor 设置：已写入 cursor.general.disableHttp2: true（等价于 Network 里选 HTTP/1.1）
DNS：在 dns_config.yaml 加入 +.cursor.sh/com/cursorapi.com 的 fake-ip-filter，避免再解析到 198.18.0.x
yarn patch:verge-cursor-bypass：现在会同时 patch bypass、DNS 和 Cursor HTTP/1.1 设置
请你现在做这 3 步（必须重启 Cursor）
Clash Verge → 刷新订阅（让新 DNS 配置合并进内核）
完全退出 Cursor（托盘也要关），再重新打开
Settings → Network → Run Diagnostic
预期结果
DNS 应解析到真实 AWS IP（如 75.101.x.x），而不是 198.18.0.8
Chat、Agent 应变绿
若仍失败
在 Cursor → Settings → Network 确认 HTTP Compatibility Mode 显示为 HTTP/1.1（不是 HTTP/2）。

或在 Clash Verge 里 关闭「系统代理」、只保留 TUN（二选一即可，不必同时开），再测一次。

重启后把新的 Diagnostic 结果发我，我可以继续帮你看。

**后台命令说明**：之前用一行 `node -e` 在 PowerShell 里查 Cursor 的 HTTP 相关配置项时，因路径转义失败（exit 1）。后来改用独立脚本已找到关键项：`cursor.general.disableHttp2`。

**当前状态**（上一轮已做完）：
- Clash 侧：Cursor 流量走 **DIRECT**，DNS 已加 fake-ip 例外
- Cursor 侧：已设置 **`cursor.general.disableHttp2: true`**（HTTP/1.1 模式）
- 已执行 `yarn patch:verge-cursor-bypass`，测试通过

**请你本地再做一次**：
1. Clash Verge → **刷新订阅**
2. **完全退出并重启 Cursor**
3. Settings → Network → **Run Diagnostic**

若 Chat / Agent 仍红，在 Network 里确认显示 **HTTP/1.1**，并把新的诊断结果发我。
