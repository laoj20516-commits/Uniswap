# SyncNode 统一认证候选

V2.5 在同一 HTTPS Origin 上提供系统 Passkey、内部 HMAC 和 RC2 只读账户入口。启用后，RC2 的余额、交易历史、公开账户和权限读取均要求系统登录及同网络、同账户的有效 WalletConnect 会话。启用前，现有入口按原策略运行。

## 配置和登记

1. 分别生成两个独立的 32 字节随机值，以无填充 Base64URL 写入仓库外的私有文件。使用本机的受限权限，避免将内容写入终端历史和日志。
2. 在 V2.5 进程设置 `SYNCNODE_UNIFIED_AUTH=1`。将 `SYNCNODE_AUTH_ENROLLMENT_FILE` 和 `SYNCNODE_AUTH_HMAC_FILE` 分别设为两个文件的绝对路径。
3. 在配置的 HTTPS Origin 打开 `/workflow/tron-wallet.html`，输入管理员登记令牌，完成系统设备登记，再使用 Passkey 登录。令牌在文件最后写入后 15 分钟过期。服务端在发出登记挑战时一次性消费令牌。登记取消或失败后，管理员需写入全新的随机令牌并重启候选。每个数据库只登记一个系统凭据。WebAuthn 同步凭据可能在多台设备上使用，登记证明的是凭据获准使用系统。
4. 在 RC2 选择 Mainnet 或 Nile，并由钱包持有人批准连接。钱包状态继续由现有 V2.4/V2.5 会话账本同步。系统登录会话使用独立 Cookie，最长 15 分钟。

认证数据库 `unified-authentication.sqlite` 位于 V2.5 私有数据目录。备份时使用 SQLite 一致性备份，包含有效的事务。数据库重建会撤销现有系统登录和登记，也会丢失防重放历史。维护时应保留备份，重新启用前轮换内部 HMAC 密钥和登记令牌。

## 内部消息

`POST /api/unified-auth/internal/status` 接受 `application/octet-stream`。请求需设置 `X-SyncNode-Timestamp`（13 位 Unix 毫秒）、`X-SyncNode-Nonce`（32 字节随机值的 Base64URL）及 `X-SyncNode-Signature`（小写十六进制）。

签名输入依次为大写 HTTP 方法、完整固定路径、时间戳、nonce 和原始正文的 SHA-256 小写十六进制摘要。各项以 LF 分隔，末尾无换行。时间窗口为 60 秒。同一请求在窗口内重放会返回 409，服务重启后规则仍有效。

## 验收

### 独立公网登录网关

在候选和网关进程设置相同的 `SYNCNODE_AUTH_CANDIDATE_ORIGIN`。使用独立公网域名，在 HTTPS 代理中保留该域名的 Host，并将流量转发到本机 `127.0.0.1:8827`。用 `node server/public-passkey-gateway.mjs` 启动网关。候选后端 `8826` 继续只监听本机，供网关和内部 HMAC 调用使用。

网关只提供登录页、登录握手、会话查询及注销。首次登记默认关闭，管理员可在网关进程设置 `SYNCNODE_AUTH_ENROLLMENT_UNTIL` 为未来 15 分钟内的 ISO 8601 时间。开放期间仍需候选的管理员登记令牌。所有变更请求同时检查精确 Origin 和 `X-SyncNode-CSRF: 1`。

设置 `SYNCNODE_GATEWAY_RATE_DB` 为私有本机目录下 SQLite 文件的绝对路径。同一主机上的网关进程须使用同一个文件。每个 60 秒窗口内，单客户端每条认证路由最多 10 次，路由共享配额为 30 次，全局最多 120 次。普通请求合计最多 90 次，预留容量供已发挑战的验证和登录后的首次会话查询使用。预留资格与客户端及后端签发的 Cookie 绑定，每次资格只用一次。超限响应提供 `Retry-After`。SQLite 记录聚合次数及最后发生时间。

公开部署时，为网关设置 `SYNCNODE_GATEWAY_PROXY_TOKEN_FILE`，文件内为独立的 32 字节 Base64URL 随机令牌。受控边缘代理必须清除客户端提交的 `X-SyncNode-Edge-Token` 和 `X-SyncNode-Client-IP`，再分别写入内部令牌和代理实际确认的单个客户端 IP。网关只在本机连接上接受该令牌；IPv6 按 /64 归组。未配置代理令牌时，网关使用连接对端地址，忽略转发地址。

使用 `node --test test-v25/public-passkey-gateway.test.mjs` 复核网关白名单、登记窗口、会话要求、Origin 及限流。

运行 `node --test test-v25/unified-authentication.test.mjs`。该测试启动两个临时 HTTPS 监听，通过网关及经过证书校验的后端连接，在 Chromium 虚拟认证器中执行 WebAuthn 登记及登录。测试还覆盖 RC2 只读门禁、HMAC 正文校验和数据库重开后的重放拦截。Safari、实体设备和容器部署需在目标环境验收。
