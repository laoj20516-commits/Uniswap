# SyncNode v1.5.2 离线实验
依赖现有 monorepo 的 Node、TypeScript、Playwright Chromium。源码已写入原工作区。请勿重复应用补丁。
在 packages/syncnode-v2.4 下双击 Start-LAB-152.cmd，打开 http://127.0.0.1:18783/ 。点击启动模拟流程，然后选择批准、拒绝或断开，等待 60 秒可观察超时。新一轮实验会重建内存状态。刷新实验状态可恢复当前进程的视图。导出的 JSON 不包含会话和请求标识。
Test-LAB-152.cmd 重新编译实验源码、生成合成场景结果并运行归档测试和 Playwright。测试端口为 18781 和 18782。自动化使用短等待窗口。报告写入 automation/offline-lab152/LAB-152-REPORT.json。
真实 PWA 的批准诊断单独运行。需同时更新服务端和静态页面，检查 /pwa/release.json 的 revision。未部署或重启任何生产服务。主工程测试命令见 REGRESSION-REPORT.json，args 前加 node。
本包为增量源码，仓库构建修复单列于 fix13-14。真实批准仍须持有人确认。请参阅 IMPLEMENTATION-REPORT.json。
