# Wallet Launcher 仓库集成

R9 基线为 R8 验收候选 ZIP。来源 SHA-256 为 8efd3df420f0642b31515f712b9b0abab55d7a9d4eff774b0efebd03a567e32c。导入目录为 automation/universal-wallet-launcher。

Launcher 在 Windows 和 Docker 主机侧监听 127.0.0.1:8809，容器内端口为 8799。进入子模块运行 npm test、npm start 或 docker compose -p syncnode-r9-launcher up --build。会话、发布状态及钱包目录均通过只读接口读取，界面区分在线、上次成功记录及暂不可用。

RC2 可在启动环境中设置 SYNCNODE_R9_DIRECTORY=1，以复用 Launcher 的 WalletGuide 服务。可以配置 SYNCNODE_WALLETGUIDE_PROJECT_ID，未设置时 Launcher 从现有部署读取公开项目标识。在线目录不可用时回退到原 RC2 目录服务。该接入使用现有 RC2 SDK 和原有配对流程。

R8 的独立容器继续使用主机端口 8799。最终发布依赖长期运行、真机及独立安全验收。

## R10 运行验收

- Windows 重启时启用 SYNCNODE_R9_DIRECTORY=1。线上 RC2 浏览器实测 39 条，TronLink 固定第一，38 条 WalletGuide 记录标注兼容性待验收。
- 隔离 HTTP 实例使用无效测试项目标识验证回退，返回 HTTP 200 和 TronLink 固定条目。未中断官方线上接口来模拟故障。
- 重启后在线 V2.4 与 V2.5 均为 IDLE，synchronized=false，V2.5 广播关闭。已连接场景待验收。
- npm audit --omit=dev 报告 36 个依赖条目，25 个高危、11 个低危、0 个严重，包含 AppKit 与 TRON 钱包适配依赖链。条目数可能包含依赖传播。发布安全门禁未通过。
- iOS／Android 受控唤起、独立审查和 72 小时证据待完成。

## R11 安全修复与可靠性

本轮升级前生产审计有 36 个高危与 11 个低危依赖条目。按公告去重后，高危源为 GHSA-37g9-w4hg-h9qr（ws）和 GHSA-mrhx-c7xc-m3w5（zod）。低危源为 elliptic 和 node-forge，各一项。zod 旧主版本路径为 @reown/appkit-wallet 和 @coinbase/cdp-sdk。固定 ws 8.23.0 与 node-forge 1.4.4 后，生产审计剩余 12 个高危和 12 个低危传播条目，仅剩 zod 与 elliptic 两条公告。zod 3.x 路径需上游兼容升级或独立审查。

R8 最初三次失败发生于北京时间 04:41:29、04:41:39、04:41:49，分别为第 27、28、29 轮。R8 容器当时未重启。旧日志不记录失败端点、状态码或异常类型，因此三次根因均未证实。保留 R8 原始日志。

R11 增加有界退避、缓存有效期与失效标记，以及按端点记录 HTTP 或脱敏异常。通过本地隔离真实 HTTP 503 注入验证了重试、过期和恢复。R11 使用 8809 单独验收，R8 仍使用 8799。

## R12 安全缺口与候选验收

将 @base-org/account 下满足 ^1.0.0 的 @coinbase/cdp-sdk 从 1.62.0 固定到 1.64.0。该路径现在解析 zod 4.6.7，@reown/appkit-wallet 仍解析 zod 3.22.4，查询到的 2.0.0 仍声明这一版本。elliptic 6.6.1 由 @ethersproject/signing-key 引入，公开 npm 最新版本仍为 6.6.1。生产审计剩 10 个高危、12 个低危传播条目，对应 GHSA-mrhx-c7xc-m3w5 和 GHSA-848j-6mx2-7j84。

Windows 启动日志确认 V2.5 新进程加载 ws 8.23.0、node-forge 1.4.4。线上 V2.5 和 RC2 两网广播关闭，V2.4、V2.5 均为 IDLE。Windows、候选 Docker 各 98 项通过，SDK 构建及联合回归 65 项通过。隔离 HTTP 503 验证探测逐端点记录状态与错误，健康端点继续显示 200。

R12 连续探测使用 8812，R8 和 R11 原始日志保留。历史三次失败根因为 UNKNOWN。已连接会话、真机、72 小时和独立审查待验收。

## R13 依赖审计与发布判定

生产审计为 10 个高危、12 个低危传播条目，对应两条未关闭公告。所检的八个 SDK 及依赖安装版本与锁文件一致，锁文件均记录完整性字段。

- GHSA-mrhx-c7xc-m3w5。TRON WalletConnect SDK 4.0.4 仍依赖 AppKit 1.8.20。核查时 AppKit Wallet 2.0.0 仍固定 Zod 3.22.4。现用包的 W3mFrame 对消息执行 Zod 校验，具体生产可达性待独立审查。
- GHSA-848j-6mx2-7j84。Ethers signing-key 5.8.0 固定 elliptic 6.6.1，并提供使用该实现的签名方法。官方公告未列已修复版本，生产签名调用可达性待独立审查。

Windows 与独立候选 Docker 各 98 项通过，RC2 联合回归 65 项通过。线上启动日志仍记录 ws 8.23.0 和 node-forge 1.4.4。运行状态为 IDLE，V2.5 与 RC2 两网广播关闭。R13 候选监听 8813，与 R8、R11、R12 分开。

## R14 Launcher 运行时隔离

独立 Launcher 运行时入口仅导入本地模块及 Node 内置模块。Windows 启动脚本和 Docker CMD 使用 Node 权限模式，允许读取 Launcher 目录，限制外部文件读取、文件写入及子进程启动。候选容器保留非 root、只读根文件系统、移除 Linux capabilities、本机端口绑定及资源限制。HTTPS 出站继续用于在线目录和状态读取。

Docker 镜像中确认无法解析 zod、elliptic 与 @reown/appkit。Windows 权限回归覆盖工作目录外读权限及子进程拒绝。候选容器在 8814 实测读取 38 条目录记录及双 IDLE 状态。受 PID 约束的 Docker 回归使用单并发执行。

RC2 的浏览器 SDK 和主服务依赖仍有原有路径。AppKit Wallet 的 Zod 用于 W3mFrame 消息校验，elliptic 由 Ethers signing-key 引入。独立 Launcher 的隔离结果只覆盖 Launcher 进程和镜像。RC2 剩余公告、独立审查、真机及完整稳定性门禁继续开放。

## R15 Docker 并发复现与生产依赖边界

在 64 PID 上限的 R14 容器复现默认并发测试异常。复现日志为工作区 work/r15-docker-parallel-repro.txt，记录 SIGABRT、pthread_create 资源不可用以及 pids.events max 从 3 增至 8。Launcher 测试入口限制文件并发为 2。保留相同容器约束，新镜像中 npm test 通过 99 项，max 前后均为 0。现存运行容器以并发 2 复跑，也通过 99 项且拒绝计数未增加。原 HTTP 并发场景仍在测试套件中。

Node 权限回归确认 Launcher 能读取自身文件、响应本机 HTTP，并拒绝访问父目录和启动子进程。该证据与容器非 root、只读根文件系统、capability 及 PID 限制共同适用。

RC2 当前浏览器连接使用 SDK 的 onUri 分支。上游在同一模块静态导入 AppKit，完整模态框分支会调用 createAppKit，AppKit Wallet 另有 W3mFrame 消息校验路径。Ethers signing-key 实现含 elliptic 签名调用，Wallet CLI 生产依赖树包含该路径。尚未完成覆盖所有生产调用入口的独立运行时审查，两条公告保留开放。

R13 连续探测保留。线上只读状态采样为 IDLE，synchronized=false，V2.5 广播关闭。已连接会话、真机、独立安全审查及最终打包仍待验收。

## 最终生产验收复核

线上 RC2 浏览器复验为 39 条目录记录，TronLink 第一，38 条标注兼容性待验收。线上 V2.4 与 V2.5 均为 IDLE，同步值 false，V2.5 和 RC2 两网广播关闭。断开和会话失效相关定向回归 8/8，属于自动化测试，真机已连接场景仍待验收。

R13 探测端口 8813 的容器镜像 ID 为 sha256:afb3482687cf863faba5cd439eb7f5d2a07d6ea46b6958632d732b4fdd51aac5，与 R14 镜像不同。容器启动时间为 2026-12-06 04:51:10 北京时间，重启次数 0。复核采样为 34 轮、0 次失败。该探测不用于其他构建的时长验收。

两条依赖公告仍开放，独立安全审查及 iOS、Android 受控真机证据待取得。发布门禁保持阻塞。
