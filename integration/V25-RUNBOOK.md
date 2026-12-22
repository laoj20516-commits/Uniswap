# Defensive Lab v2.5 运行说明

这个版本名称属于防御实验室，RC2 原有 V2.5 钱包服务仍使用其现有名称。

## Linux 隔离事件通道

在此目录设置各自不同的 `SYNCNODE_GATEWAY_TOKEN` 与 `SYNCNODE_LAB_TOKEN`（至少 32 个 ASCII 字母或数字）。在 Linux Docker 或 Docker Desktop 执行：

```text
docker compose -p syncnode-v25 -f compose.realtime.yaml up --build -d event-gateway
```

该验收配置保持容器 `network_mode: none`，网关 HTTP 端点仅在容器回环可达。通过 `docker compose exec -T event-gateway` 发起本机测试。POST `/api/synthetic` 只接受空对象、实验令牌和同源 Origin，入队一次固定四队回归。钱包及浏览器事件分别使用 `/api/wallet` 和 `/api/browser`。可附带 32 位小写十六进制 `Idempotency-Key`，并从 `/api/status` 查看实际确认状态与证据。

实时队列由控制器单独持有。四队仍使用不同的 UID 和 Unix socket。实际网页及钱包观测送蓝队执行规则。红、蓝、紫、白四队共同处理固定合成实验，外部事件不带预期标签。

## iPhone Safari 自有页面

在有受信任测试证书、且授权 iPhone 可达的自有主机上启动：

```text
python -B gateway.py --bind 0.0.0.0 --port 8873 --https-origin https://lab.example.test:8873 --tls-cert cert.pem --tls-key key.pem
```

将示例域名替换为确实由你控制且与证书匹配的测试域名。HTTPS 实例仅接收已授权的浏览器观测。验收时在真机打开该页面，输入实验令牌并启动观测，验证切换前后台、CSP 自检、报告显示，以及刷新后证据仍在。请用 Mac Web Inspector 留存本页实际事件结果。目录不提供安装证书、扩大设备权限或读取其他应用容器的操作。

## WalletGuide 和 WalletConnect

为 RC2 进程显式配置自有 `SYNCNODE_WALLETGUIDE_PROJECT_ID`，访问原钱包页面中的目录区域。浏览器只获得经过 TRON 筛选和去重的名称，配对仍经过原有 RC2 用户授权流程。连接、断开和恢复现场使用授权测试钱包完成，检查选定网络与过期状态。访问私有页面、配对 URI 和原生 SDK 原始状态均留在原钱包流程中，网关仅收状态枚举。

## 真机签名与 XCTest

v2.3 iOS 测试应用及签名脚本继续作为真机验证入口。按其 README 在 Mac 上签名并运行 Writer、Reader、Outside。用 `import_ios.py` 导入确认过摘要的回执，原始 `.xcresult` 留给审查方。导入状态维持 REVIEW_REQUIRED，直到取得实际真机验收证据。

## Windows RC2 脱敏转发

在与隔离实验共享同一 Docker Desktop 的 Windows 主机启动 RC2 时，将
`SYNCNODE_GATEWAY_DOCKER_CONTAINER` 设置为实际的 Compose 网关容器名，
例如 `syncnode-wc-acceptance-event-gateway-1`。RC2 通过 Docker exec 的标准输入传送白名单状态字段。
网关令牌由容器内转发程序读取。隔离容器保持 `network_mode: none`，无需发布 HTTP 端口。
Windows 发射器是尽力投递。网关返回 HTTP 202 后，SQLite 队列负责后续处理。
