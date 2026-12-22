# SyncNode R5.62 — 本地验收控制台（生产加固基础版）

## 1. 交付边界

基于实际检查的 R5.61 workflow.mjs，保留原文件在 src/lab-workflow.mjs 作为参考，未接入控制台。原 R5.61 使用 Nile 固定 RPC、实验账户、有限额度及自转测试。本版本实现本地管理、模拟任务、持久化审计、实例锁、停止与恢复，不提供真实资金签名或广播接口，不读取外部钱包密钥，不自动确认 TronLink。不是已完成的生产资金执行系统。

## 2. Windows 安装与运行（方法 A）

安装 Node.js 22 或更新版本。解压后在 PowerShell 进入目录；无第三方 npm 依赖。

```powershell
node --version
npm test
$env:SYNCNODE_ADMIN_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
# 在受控终端查看令牌，勿分享或记录
$env:SYNCNODE_ADMIN_TOKEN
npm start
```

在同一台电脑的浏览器访问 <http://127.0.0.1:8765，输入令牌，点击状态、创建模拟计划、执行模拟、审计。金额单位为最小单位，范围> 1 到 1000000。Ctrl+C 正常退出。也可以使用 `powershell -File START.ps1` 启动。监听只允许本机，不能直接对公网或 iPhone 开放。不要把令牌写进源码。Windows NTFS 数据目录权限需由管理员设置。

## 3. 方法 B：本地 REST 接口

在第二个受控终端设置相同令牌，再执行：

```powershell
$h = @{Authorization = "Bearer $env:SYNCNODE_ADMIN_TOKEN"}
$u = 'http://127.0.0.1:8765'
Invoke-RestMethod "$u/status" -Headers $h
$p = Invoke-RestMethod "$u/plan" -Method Post -Headers $h -ContentType 'application/json' -Body '{"network":"nile","mode":"SIMULATION","amount":"1"}'
Invoke-RestMethod "$u/run" -Method Post -Headers $h -ContentType 'application/json' -Body (@{id=$p.id}|ConvertTo-Json)
Invoke-RestMethod "$u/audit" -Headers $h
```

POST /stop 与 /resume 请求体均为 {}。停止状态在重启后保留。计划只能执行一次。GET /status 明确返回 broadcastEnabled:false 和 productionE2ESuccess:false。模拟阶段不是链上证据。

## 4. 方法 C：现有 V2.4/V2.5 对接

详见 docs/INTEGRATION.zh.md。控制台只适合作为独立验收工具；未合并现有生产代码。WalletConnect、Passkey、DeviceApproval、KeyVault 与签名服务需在实际仓库内分别审查，不能将模拟状态映射为真实批准。

## 5. 数据与恢复

默认目录 data，可通过 SYNCNODE_DATA 指定。audit.jsonl 按顺序记录事件、前项摘要及 SHA-256 摘要；重启时检查链条并重建模拟任务和停止状态。摘要链只能检测部分损坏或修改，不是防管理员篡改的审计系统。正常停止后离线复制整个数据目录备份；恢复前保留原件。异常退出后 instance.lock 可能残留，必须确认旧进程已经退出并备份后方可人工移除。损坏的日志不自动修复，启动失败时不要清空历史。未实施自动备份或操作系统服务注册。

## 6. 验收与限制

运行 npm test；见 TEST.txt。测试覆盖模式/网络限制、金额限制、拒绝外部地址、重复执行、停止持久化、实例锁和日志损坏。没有真实 Nile 请求、私钥、签名、广播、真实回执，也未验证 Windows 真机运行。HTTP 接口仅适用于受控本机验收，未进行渗透测试，单一管理令牌不等于完整 RBAC。生产资金系统尚未交付。
