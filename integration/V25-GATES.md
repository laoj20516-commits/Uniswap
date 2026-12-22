# Defensive Lab v2.5 · 实施与验收边界

- V25-G01 · 已接入自有 HTTPS 页面的驻留、生命周期、JS 异常、CSP、存储及 Canary 观测。Chrome 本机 TLS 和 CSP 实测通过。真实 iPhone Safari 与 Web Inspector 待验收。
- V25-G02 · RC2 WalletGuide 接入 Reown AppKit 同源目录，按 TRON 网络筛选、去重、缓存，TronLink 固定首项。目录授权、跨网络兼容以自有 Project ID 的在线运行确认。本机无 ID 请求返回 403，目录行为由夹具测试验证。
- V25-G03 · 复用 RC2 WalletConnect 2.0。由现有会话验证结果提取网络和过期状态，本机测试覆盖拒绝跨链及浏览器恢复。授权钱包的实际 Relay 会话待验收。
- V25-G04 · 已在 Linux Compose 用不同 UID 的 Unix socket 工作进程执行队列任务。网关重启后，同事件 ID 重复提交不增加证据。工作队列启动、租约过期、重试和原子确认已测试。
- V25-G05 · Writer、Reader、Outside 三个试验应用保留。Mac 签名和授权 iPhone 的 XCTest 待验收。
- V25-G06 · 自有页面的在线观测调用 M01、M02、M03、M08，RC2 脱敏状态调用 M04、M05，M10 用于关联。四队固定合成实验覆验 M01–M10。M09 真机结论仍来自独立证据复核。
- V25-G07 · Dashboard 从 SQLite 显示真实队列及检测记录；HTTPS 实例的证据查询需实验令牌。
- V25-G08 · Linux 网关重启及已提交事件去重复验通过。进程中断由租约到期后重领，最终证据与确认共享 SQLite 事务。
- V25-G09 · v2.2 已通过 SOAK-01。v2.5 专属长期运行尚未验收。
- V25-G10 · 工程源码已增量实现，未生成 v2.5 最终发布包。
