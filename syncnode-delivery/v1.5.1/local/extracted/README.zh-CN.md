# SyncNode-R5.48-v1.5.0-Unified-Interaction-Integrated
本包按原工程相对路径提供增量源码。需要原有 V2.5、R5.48 工作区和依赖。本机修改已经写入，勿重复应用。
其他相同基线请在仓库外空目录运行 git init，按原相对路径复制 changed 中列出的原件，避开仓库行尾转换。先运行 git -c core.autocrlf=false apply --check $patch，确认无冲突后去掉 --check 执行。按 post 核对哈希后复制回 packages/syncnode-v2.4。$patch 为补丁绝对路径。
双击 Start-LAB-150.cmd 仅运行内存 Mock，输出当前目录 LAB-REPORT.json，每次重新生成。批准、拒绝和超时分别使用不同合成请求。实验不连接生产接口。
复测命令见 REGRESSION-REPORT.json，args 前加 node。React 主适配器使用 npm run build。服务端与页面需同时更新，重新加载服务后检查 /pwa/release.json，版本冲突请联网刷新。刷新后重新连接以获取账户状态。
本包未部署，未做真机验收。详细限制见 IMPLEMENTATION-REPORT.json 和 ACCEPTANCE.json。
