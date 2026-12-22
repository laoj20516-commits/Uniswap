# Docker 本地 TRON 链验收

## 已运行的环境

TRE 镜像 tronbox/tre:2.0.0，实际镜像 ID `sha256:f4332e11df12a9f360639a4546fd046593909630fda48af00b30410c144342f0`。Docker Desktop 的 internal 网络未向 Windows 宿主发布端口，因此新增独立 nginx 网关：TRE 仅处在 internal 网络中，网关仅将允许的 /wallet、/walletsolidity、/healthcheck 路径暴露到 `127.0.0.1:19090`。/admin 被拒绝，未公开账户管理或私钥查询接口。网关镜像已按已下载的 RepoDigest 固定。

这是独立的个人开发链，不是 Nile、Shasta 或主网。TRE 会提供开发账户/管理员能力，不能对公网开放或存入真实资产。脚本硬编码本机节点，检查 Docker TRE 容器标签与镜像 ID、网关 loopback 绑定，并拒绝 Nile 创世块。没有读取或导入用户的真实私钥。

## 启动和验收

在 `D:\my-uniswap-interface-main\packages\syncnode-security-lab` 执行：

```powershell
npm run docker:up --workspaces=false
npm run docker:verify --workspaces=false
npm run docker:dashboard --workspaces=false
```

验收页面 <http://127.0.0.1:8772/docker-lab/> 。用户可查看已有实测记录，或勾选透明权限测试说明后重新执行，再下载原始 JSON。页面与原 8771 模拟/Nile 页面隔离。首次启动须等待 TRE /healthcheck 为 OK；如果镜像 ID 与锁定版本不同，脚本明确拒绝，不应删除检查来凑通过。

docker:verify 只操作公开数值 1、2、3 对应的开发私钥。数值 1 是 TRE 本地 genesis 资金账户；数值 2 是专用实验付款/权限账户；数值 3 是收款账户。不要向这些公开密钥对应地址存入任何真实网络资产，也不要在其他网络重用。脚本不会连接 Nile/Mainnet，不会请求真实 TronLink。

每次验收先向专用开发账户补充本地测试 TRX，并设置明确的初始权限。真实链上实验为：

1. 普通 TRX 转账 1 SUN，恢复签名地址并核对固化接口正文、签名字节、回执和权限未变。
2. 部署独立本地 LABUSD 测试代币，转账 2.20（6 位小数）。核对唯一匹配 Transfer 事件、双方余额准确变化 2200000、权限未变。LABUSD 不是官方 USDT。构建产物来自现有归档的 TetherToken 复现产物，部署参数改为明确的本地名字与符号；docker/artifacts 保存 ABI、字节码、校验哈希和参考标准编译输入。
3. 独立明确展示 AccountPermissionUpdateContract：owner/keys/weight/threshold 保持不变，active id=2 operations 从 03+31 个零字节变为 02+31 个零字节，移除 AccountCreate 位。完整核对目标快照后，再用 owner 恢复原始 active 权限，并核对恢复成功。

额外负向检测：将权限更新正文当作“显示支付”的输入，必须 BLOCKED。该负向检测复用已透明提交的交易对象，仅作本地检查，没有新签名或新广播。它不是“隐藏权限修改交易成功”。

## 证据和实际结果

完整原始证据 `evidence/docker-local-report.json`，含本地创世块、镜像、部署、全部签名交易/回执、权限快照、代币余额和恢复交易。失败的调试记录保留在 evidence/docker-history，未抹掉失败历史。

本次最新实际结果：

- TRX_TRANSFER PASS，区块 14，txID `453cfffb8a41676977794cbd6ccc6bb58279481fb724f8cfb7add7d84839f00a`。
- TOKEN_PAYMENT PASS，区块 16，txID `c8fc7db2c7b15d9883aafa6ee6a990785cfa7353cb33c3d51149c5e9f0a4a96c`。
- TRANSPARENT_PERMISSION_UPDATE PASS，区块 17，txID `69838f72d033d7770d53068232ab8d504befe5ecc8d82f5c3d936cfe928bbd2a`。
- 负向伪装支付检查 BLOCKED。恢复权限交易执行成功。
- LABUSD 收款余额 0 → 2200000；付款余额 1000000000000 → 999997800000。
- Dashboard HTTP 200，network=DOCKER_LOCAL_TRON、overallStatus=PASS。尚未用浏览器自动化点击新的 Docker 页面按钮，实际链验收由 CLI 完成。
- 普通单元测试 31 项全部通过；类型检查及 Vite 构建通过。

读取的是 TRE 提供的 walletsolidity 接口及其区块高度，不是独立 SolidityNode、完整 DPoS 共识证明或 Nile 真实固化证明。该开发环境会快速处理区块，不能用它评价公共网络的最终性时延。

## 停止和重跑

`npm run docker:down --workspaces=false` 停止本项目两个容器，不删除卷。不要使用 docker system prune 或删除其他项目的数据。开发账户配置挂在 tre-config 卷中；完整链数据库未挂载持久卷，重建容器可能重置链状态，旧报告仍应作为历史记录，不能当成新链当前状态。失败/未知提交先按报告中的 lastAttempt.txID 查询，不盲目自动重发；再次运行脚本是明确的新一轮本地实验。

脚本开始前用独占文件锁禁止并行执行；异常退出时须核对运行进程和本地交易状态再处理残留锁。所有部署及权限操作都只在本地公开开发账户中进行，原 Nile 钱包和原生产权限不受影响。

上游资料：[TronBox TRE 快速开始](https://tronbox.io/docs/quickstart)、[官方 TRE 镜像说明](https://hub.docker.com/r/tronbox/tre)。
