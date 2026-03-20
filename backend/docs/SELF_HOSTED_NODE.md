# 自建以太坊节点指南

自建节点后，RPC 完全由自己控制，无第三方限额。本指南以 **Ethereum Mainnet** 为例；你已在用 Docker 跑子图，推荐用 Docker 跑节点，便于统一管理。

---

## 1. 前置条件

- **Docker** 已安装（Windows 建议用 Docker Desktop）
- **磁盘**：全量同步约 **1TB+**（Geth snap 同步约 800GB+；Erigon 约 500GB+，且同步更快）
- **内存**：建议 **16GB+**（Erigon 可 8GB）
- **网络**：稳定宽带，首次同步会持续数小时到数天

---

## 2. 方式一：Geth（Docker，最常用）

### 2.1 创建数据目录（持久化链数据）

Windows PowerShell：

```powershell
# 选一个足够大的盘，例如 D:\ethereum-data
New-Item -ItemType Directory -Force -Path D:\ethereum-data
```

### 2.2 启动 Geth 并开放 RPC

```powershell
docker run -d `
  --name geth-mainnet `
  -v D:\ethereum-data:/root/.ethereum `
  -p 8545:8545 `
  -p 8546:8546 `
  -p 30303:30303 `
  -p 30303:30303/udp `
  ethereum/client-go:stable `
  --http `
  --http.addr 0.0.0.0 `
  --http.port 8545 `
  --http.api eth,net,web3,txpool `
  --ws `
  --ws.addr 0.0.0.0 `
  --ws.port 8546 `
  --syncmode snap
```

- `--syncmode snap`：快照同步，比 full 快很多，适合大多数 DEX/报价场景（不需要 archive 历史状态）。
- 首次同步会持续较长时间，可用下面命令看进度：

```powershell
docker logs -f geth-mainnet
```

看到 `Block synchronization started` 或区块高度持续增长即正常。完全同步后即可当 RPC 使用。

### 2.3 验证 RPC

本机执行：

```powershell
curl -X POST -H "Content-Type: application/json" --data "{\"jsonrpc\":\"2.0\",\"method\":\"eth_blockNumber\",\"params\":[],\"id\":1}" http://localhost:8545
```

若有返回 `{"jsonrpc":"2.0","id":1,"result":"0x..."}` 即说明 RPC 正常。

---

## 3. 方式二：Erigon（Docker，省磁盘、同步更快）

Erigon 占用更小、同步更快，适合想尽快跑起自建节点的场景。

### 3.1 数据目录

```powershell
New-Item -ItemType Directory -Force -Path D:\erigon-data
```

### 3.2 启动 Erigon

```powershell
docker run -d `
  --name erigon-mainnet `
  -v D:\erigon-data:/home/erigon `
  -p 8545:8545 `
  -p 30303:30303 `
  -p 30303:30303/udp `
  erigontech/erigon:stable `
  --chain mainnet `
  --http `
  --http.addr 0.0.0.0 `
  --http.port 8545
```

首次会从快照同步，等待同步完成后再用 RPC。验证方式同 2.3（`http://localhost:8545`）。

---

## 4. 在本项目中启用自建节点

节点跑起来且 RPC 验证通过后，让后端使用本机 RPC：

### 4.1 后端跑在本机（如 `yarn dev`）

在 `.env` 或 `.env.defaults` 中设置：

```bash
MAINNET_RPC_URL=http://127.0.0.1:8545
RPC_URL_1=http://127.0.0.1:8545
```

若只做主网报价/Swap，通常只需这两项。

### 4.2 后端跑在 Docker 里

若后端在 Docker 中（如 `docker-compose up backend`），同一台机器上的节点需用 **host** 或 **host.docker.internal** 访问：

- **Linux**：`MAINNET_RPC_URL=http://host.docker.internal:8545`（Docker Desktop 或 Docker 20.10+ 支持）
- 或让 backend 使用 `network_mode: host`（仅 Linux），然后用 `http://127.0.0.1:8545`

Windows / Mac Docker Desktop 下一般可直接用：

```bash
MAINNET_RPC_URL=http://host.docker.internal:8545
RPC_URL_1=http://host.docker.internal:8545
```

---

## 5. 多链自建（可选）

若 Base、Arbitrum 等也要自建：

- 每条链单独跑一个容器，使用不同数据目录和端口，例如：
  - Geth Mainnet: `8545`
  - Geth Base: `8547`（需另起容器，Base 有各自客户端/节点）
- 实际常用做法：主网自建（Geth/Erigon），其它链继续用 Alchemy/Infura 或公共 RPC，在 `.env` 里配置：

```bash
MAINNET_RPC_URL=http://127.0.0.1:8545
RPC_URL_1=http://127.0.0.1:8545
# 其他链仍用外部 API
RPC_URL_8453=https://mainnet.base.org
# ...
```

---

## 6. 常用命令

| 操作       | Geth | Erigon |
|------------|------|--------|
| 看日志     | `docker logs -f geth-mainnet` | `docker logs -f erigon-mainnet` |
| 停止       | `docker stop geth-mainnet` | `docker stop erigon-mainnet` |
| 启动       | `docker start geth-mainnet` | `docker start erigon-mainnet` |
| 删除容器   | `docker rm -f geth-mainnet`（数据在 `-v` 的目录里，不会丢） | 同左 |

---

## 7. 参考

- Geth 安装与 Docker：<https://geth.ethereum.org/docs/getting-started/installing-geth>
- Geth Docker 镜像：<https://hub.docker.com/r/ethereum/client-go>
- Erigon Docker：<https://docs.erigon.tech/installation/docker>
- 本项目 RPC 配置说明：[RPC_API_SOURCES.md](./RPC_API_SOURCES.md)、[LOCAL_FIRST_AND_RPC.md](./LOCAL_FIRST_AND_RPC.md)
