# 🚀 部署脚本更新完成

## ✅ 已调整的脚本

### 1. `scripts/deploy-subgraph.sh` - 主要部署脚本

**调整内容**:
- ✅ 子图名称：`laotl5342/uniswap-v3-tokens` → `uniswap/uniswap-v3`
- ✅ 构建命令：`graph build v3-tokens-subgraph.yaml` → `graph build`
- ✅ 创建命令：使用正确的子图名称
- ✅ 部署命令：使用正确的子图名称
- ✅ 添加了连接测试功能

**关键变更**:
```bash
# 之前
graph create --node $GRAPH_NODE_URL laotl5342/uniswap-v3-tokens
graph deploy --node $GRAPH_NODE_URL --ipfs $IPFS_URL --network mainnet laotl5342/uniswap-v3-tokens

# 现在
graph create --node $GRAPH_NODE_URL uniswap/uniswap-v3
graph deploy --node $GRAPH_NODE_URL --ipfs $IPFS_URL --network mainnet uniswap/uniswap-v3
```

### 2. `scripts/start-subgraph.sh` - 启动脚本

**调整内容**:
- ✅ 子图名称：`laotl5342/uniswap-v3-tokens` → `uniswap/uniswap-v3`
- ✅ 构建命令：`graph build v3-tokens-subgraph.yaml` → `graph build`
- ✅ 创建命令：移除不必要的 `--ipfs` 参数
- ✅ 添加了连接测试功能

**关键变更**:
```bash
# 之前
graph create --node $GRAPH_NODE_URL --ipfs $IPFS_URL laotl5342/uniswap-v3-tokens
graph deploy --node $GRAPH_NODE_URL --ipfs $IPFS_URL --network mainnet laotl5342/uniswap-v3-tokens

# 现在
graph create --node $GRAPH_NODE_URL uniswap/uniswap-v3
graph deploy --node $GRAPH_NODE_URL --ipfs $IPFS_URL --network mainnet uniswap/uniswap-v3
```

### 3. `scripts/deploy-subgraph-correct.sh` - 新增正确部署脚本

**功能**:
- ✅ 使用正确的子图名称 `uniswap/uniswap-v3`
- ✅ 完整的部署流程
- ✅ 自动连接测试
- ✅ 详细的日志输出

## 🚀 使用方法

### 方法 1: 使用主要部署脚本
```bash
# 给脚本执行权限
chmod +x scripts/deploy-subgraph.sh

# 运行部署
./scripts/deploy-subgraph.sh
```

### 方法 2: 使用启动脚本
```bash
# 给脚本执行权限
chmod +x scripts/start-subgraph.sh

# 运行部署
./scripts/start-subgraph.sh
```

### 方法 3: 使用新的正确部署脚本
```bash
# 给脚本执行权限
chmod +x scripts/deploy-subgraph-correct.sh

# 运行部署
./scripts/deploy-subgraph-correct.sh
```

## 📋 部署流程

### 1. 启动 Graph Node
```bash
cd packages/uniswap-v3-subgraph
docker-compose up -d
```

### 2. 运行部署脚本
```bash
# 选择其中一个脚本
./scripts/deploy-subgraph.sh
# 或
./scripts/start-subgraph.sh
# 或
./scripts/deploy-subgraph-correct.sh
```

### 3. 验证部署
```bash
# 测试子图连接
curl -X POST http://localhost:8000/subgraphs/name/uniswap/uniswap-v3 \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'

# 验证配置
yarn test:graphql

# 测试连接
yarn test:graphql-connection
```

## 🎯 关键要点

### 1. 子图名称必须正确
```bash
# ✅ 正确
uniswap/uniswap-v3

# ❌ 错误
laotl5342/uniswap-v3-tokens
laotl5342/uniswap-v3-local
```

### 2. 构建命令使用标准文件
```bash
# ✅ 正确
graph build

# ❌ 错误
graph build v3-tokens-subgraph.yaml
```

### 3. 创建子图时不需要 --ipfs 参数
```bash
# ✅ 正确
graph create --node $GRAPH_NODE_URL uniswap/uniswap-v3

# ❌ 错误
graph create --node $GRAPH_NODE_URL --ipfs $IPFS_URL uniswap/uniswap-v3
```

## 🔍 故障排除

### 问题 1: 子图名称冲突
**症状**: 创建子图时提示已存在
**解决方案**: 删除旧子图或使用不同名称

### 问题 2: 构建失败
**症状**: `graph build` 命令失败
**解决方案**: 检查 `subgraph.yaml` 文件是否正确

### 问题 3: 部署失败
**症状**: 部署时网络错误
**解决方案**: 检查 Graph Node 和 IPFS 是否正常运行

## 🎉 更新完成！

现在所有部署脚本都使用正确的子图名称 `uniswap/uniswap-v3`，完全匹配前端期望：

✅ **子图名称**: `uniswap/uniswap-v3`  
✅ **访问路径**: `/subgraphs/name/uniswap/uniswap-v3`  
✅ **部署脚本**: 所有脚本都已更新  
✅ **连接测试**: 自动测试部署结果  

您可以使用任何一个部署脚本来正确部署子图了！🚀 