# SyncNode v1.0 RC2

仅本地虚拟积分实验。Node 22.16.0。运行 `node dist/server.js`，浏览器访问 127.0.0.1:8080。重新构建：`npm install` 后 `npm test`。

RC2 新增会话恢复接口、授权计划过期、重新认证时撤销旧权限、HTTP 输入检查及回归测试。实际 44/44（含 8 项 HTTP 测试），目标 100。Docker、Windows、Playwright 未验收。身份仍为模拟，Owner 仍为内部 HMAC 演示。未完成独立十模块拆分、真实 WebAuthn、自动任务调度。审计哈希链不能防止整体重写。Docker 无网络模式不能从宿主浏览器访问。

## RC3 增量

将会话校验、权限有效期、积分金额、挑战校验、审计验证拆为五个实际调用的 TypeScript 模块。新增20项边界测试，Node Test 64/64。Python Playwright 浏览器尝试被环境管理员策略阻断，未通过浏览器验收。Docker 和 Windows 未运行；真实 WebAuthn、独立 Owner 签名及自动调度未实现。仅限本地合成积分，不得用于真实钱包。运行 `npm test` 复验，或 `node dist/server.js` 启动。浏览器测试脚本为 `tests/browser/smoke.py`，需 Python Playwright 和 Chromium（可通过 CHROMIUM_PATH 指定）。
