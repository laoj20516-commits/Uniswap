# 手动启动子图服务（无需 Docker）

## 前提条件

1. **Node.js 18+**
2. **PostgreSQL 15+**
3. **IPFS 节点**
4. **以太坊节点或 RPC 服务**

## 步骤

### 1. 安装 Graph CLI

```bash
npm install -g @graphprotocol/graph-cli
```

### 2. 启动 PostgreSQL

```bash
# Windows (使用 Chocolatey)
choco install postgresql15

# 或下载安装包
# https://www.postgresql.org/download/windows/

# 启动服务
net start postgresql-x64-15
```

### 3. 启动 IPFS

```bash
# 下载 IPFS Desktop
# https://ipfs.io/docs/install/ipfs-desktop/

# 或使用命令行
ipfs daemon
```

### 4. 配置环境变量

创建 `.env` 文件：

```env
GRAPH_NODE_URL=http://localhost:8000
IPFS_URL=http://localhost:5001
ETHEREUM_RPC=https://mainnet.infura.io/v3/YOUR_PROJECT_ID
POSTGRES_DB=graph_node
POSTGRES_USER=graph_node
POSTGRES_PASSWORD=let-me-in
```

### 5. 部署子图

```bash
cd packages/uniswap-v3-subgraph

# 安装依赖
yarn install

# 生成代码
yarn codegen

# 构建子图
yarn build

# 创建子图
graph create --node http://localhost:8000 --ipfs http://localhost:5001 laotl5342/uniswap-v3-local

# 部署子图
graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 --network mainnet laotl5342/uniswap-v3-local
```

### 6. 启动服务器

```bash
cd server
yarn dev
```

## 注意事项

- 手动启动需要更多配置和依赖
- 建议使用 Docker 方案以获得更好的隔离性和一致性
- 确保所有服务端口未被占用 