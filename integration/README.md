# SyncNode Unified Integration · RC2 / 防御实验室 v2.3

本地集成入口。复用 `packages/syncnode-v2.4` 的原 RC2 钱包流程与 v2.2 检测器。v2.3 iOS 工程继续独立运行。服务写入的记录只含受限状态和测试观测。RC2 旧版业务日志与本网关分开管理。

## Windows 本机运行

在同一 PowerShell 会话设置两枚不同的随机令牌。这些值只用于本地实验网关。

```powershell
$env:SYNCNODE_GATEWAY_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:SYNCNODE_LAB_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:SYNCNODE_GATEWAY_URL = 'http://127.0.0.1:8873/api/wallet'
python -B gateway.py
```

从持有前两项 RC2 网关环境变量的父进程启动原 V2.5 服务时，RC2 适配器才会启用。启动原服务前沿用其本地配置与授权流程。网关仅允许固定的回环目的地，传输失败不会阻塞 RC2。打开 <http://127.0.0.1:8873/> 可查看 SQLite 实际数据。网页采集需要单独输入实验令牌，令牌不写入本地存储。该页面用于自有测试网页，可由支持相同本地运行方式的浏览器执行。

```text
python -B gateway.py --synthetic-checks
python -B run_lab_regression.py --db runtime/gateway.sqlite
python -B -m unittest discover -s tests -v
```

## iOS 回执导入

v2.3 的 `Scripts/run-device.sh` 先在授权设备上完成签名核查和 XCTest，再导出 `signed-entitlements.json`、`xctest-tests.json` 和摘要清单。独立审查方需保留原始 `.xcresult`，并通过可信渠道确认两份 JSON 摘要。将两个确认过的摘要传给导入工具。

```text
python -B import_ios.py --db runtime/gateway.sqlite --signed signed-entitlements.json --signed-sha256 SIGNED_SHA256 --tests xctest-tests.json --tests-sha256 TESTS_SHA256
```

导入仅处理固定的自有测试 App 回执和指定通过用例。验收状态仍为 REVIEW_REQUIRED。测试夹具产生的回执可用于验证适配器。

## 本轮实现边界

- C01、C03、C04、C06–C09 继续使用现有 TRON 链、TronLink 首选、会话、公开资产、只读链查询和预览入口。C05 在 RC2 增加本地二维码载荷校验。C10 增加钱包事件接入。
- C02 的外部 WalletGuide 服务尚未接通。原页面保留 TronLink 和 TRON WalletConnect 入口。
- 浏览器接入 M01–M03，RC2 生命周期接入 M05，M04/M06–M08 的命令行入口仅使用既有合成夹具。M09 导入固定证据用于人工复核，M10 记录并复核统一日志链。
- 四队回归命令调用真实的 v2.2 运行入口，通过独立工作进程执行 R01–R10、离线校验证据，再写入统一日志。网关实时报文直接使用判定函数。该路径未接入 Linux UID/GID 隔离通道。v2.2 原数据库、候选 ZIP 与 SOAK-01 证据保持原样。
- 尚未运行真实 WalletConnect 配对、Mainnet/Nile 在线验收、授权 iOS 真机或 SOAK-02 至 SOAK-05。最终发布门禁仍待确认。

Defensive Lab v2.5 的运行和验收范围参见 [V25-RUNBOOK.md](V25-RUNBOOK.md) 与 [V25-GATES.md](V25-GATES.md)。
