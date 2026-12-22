# R5 兼容性候选版

Windows 启动运行 Start-R5.ps1，或在此目录运行 npm start。Docker 启动运行 docker compose up --build。访问 <http://127.0.0.1:8809。>

运行 npm test 可复验。原有 85 项回归保留，新增 4 项钱包目录及模拟会话测试。固定镜像摘要和 R4 容器限制继续适用。

官网目录为人工核对的厂商入口。钱包安装、唤起及在线 SDK 接入待实现，协议实验使用模拟适配器。

V2.4 可读取 GET /health 与 GET /api/v1/capabilities。接口继续返回 R4 兼容的 version 4 字段，应用包版本为 5.0.0。生产联调、移动端真机、长期稳定性和正式发布待验收。

## R6 在线联调

启动后点「刷新在线资料」。服务端通过官方 WalletGuide 查询 TRON 目录，也读取当前部署的 V2.4 PWA、V2.5 状态及 WalletConnect 配置。两项只读接口均使用超时、缓存和有限返回字段。可配置 SYNCNODE_WALLETGUIDE_PROJECT_ID，默认从现有部署读取公开项目标识。RC2 链接打开现有钱包连接中心。

- GET /api/v1/integration/directory 返回目录条目及读取状态。
- GET /api/v1/integration/syncnode 返回 V2.4 页面可达性、V2.5 版本、广播状态及 WalletConnect 是否配置。
- 状态 live 表示最近一次读取成功。stale 为上次成功结果，unavailable 为暂无结果。

## R7 会话监控与稳定性

GET /api/v1/integration/session 读取线上统一状态。返回字段为 relay、workflow、synchronized 和采样时间。state 为 stale 时数据来自上次成功读取。页面通过「刷新在线资料」读取该状态。

连续探测使用 node soak.mjs 秒数，依次可运行 3600、21600、86400、259200。每轮检查本地健康和在线会话状态，输出 JSON 行。运行前保持服务监听 8809。

## R8 验收记录

- R7 ZIP 摘要核对一致。Windows 与 Docker 各 97 项通过。
- 从线上读取 V2.4／V2.5 只读状态。实际重启 Launcher 容器后再次取得新采样，前后均为 IDLE，synchronized=false。
- 平台分类以浏览器报告为依据，测试覆盖 iPhone、桌面 UA 的 iPad、Android、Windows 和未知平台。
- RC2 已安装 imToken Adapter 1.3.0、WalletConnect Adapter 3.1.0、walletconnect-tron 4.0.3、Reown AppKit 1.8.20。npm ls 成功，RC2 回归 4/4。未进行独立依赖审计。
- 72 小时探测已启动，里程碑需在相应时长后根据原始日志验收。
- 钱包 App 唤起、iOS／Android 真机、已连接会话同步、独立安全审查和正式发布待验收。
