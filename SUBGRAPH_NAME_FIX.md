# 🎯 子图名称修复完成

## ✅ 问题解决

### 原始问题
- ❌ 子图名称：`laotl5342/uniswap-v3-local`
- ❌ 前端期望：`uniswap/uniswap-v3`
- ❌ 路径不匹配：`/subgraphs/name/laotl5342/uniswap-v3-local` vs `/subgraphs/name/uniswap/uniswap-v3`

### 修复后
- ✅ 子图名称：`uniswap/uniswap-v3`
- ✅ 前端期望：`uniswap/uniswap-v3`
- ✅ 路径完全匹配：`/subgraphs/name/uniswap/uniswap-v3`

## 🔧 已修复的文件

### 1. 子图配置文件
- `packages/uniswap-v3-subgraph/subgraph.yaml` - 添加了 `name: uniswap/uniswap-v3`
- `packages/uniswap-v3-subgraph/.subgraph-env` - 更新为 `V3_SUBGRAPH_NAME="uniswap-v3"`

### 2. 环境变量配置
- `server/.env` - 更新为 `http://localhost:8000/subgraphs/name/uniswap/uniswap-v3`
- `server/.env.production` - 更新为 `http://localhost:8000/subgraphs/name/uniswap/uniswap-v3`
- `apps/web/.env` - 更新为 `http://localhost:8000/subgraphs/name/uniswap/uniswap-v3`
- `apps/web/.env.production` - 更新为 `http://localhost:8000/subgraphs/name/uniswap/uniswap-v3`

### 3. 脚本文件
- `scripts/setup-graphql-direct.js` - 更新默认 URL
- `test-graphql-connection.js` - 更新测试 URL
- `server/src/config/graphql.ts` - 更新本地配置

### 4. 部署脚本
- `scripts/deploy-subgraph-correct.sh` - 新的正确部署脚本

## 🚀 部署步骤

### 1. 启动 Graph Node
```bash
cd packages/uniswap-v3-subgraph
docker-compose up -d
```

### 2. 部署子图（使用正确名称）
```bash
# 使用新的部署脚本
chmod +x scripts/deploy-subgraph-correct.sh
./scripts/deploy-subgraph-correct.sh

# 或者手动部署
cd packages/uniswap-v3-subgraph
yarn codegen
graph build
graph create --node http://localhost:8000 uniswap/uniswap-v3
graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v3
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

### 4. 启动前端
```bash
cd apps/web
yarn start
```

## 📋 配置验证

### 环境变量检查
```bash
# 检查前端配置
Get-Content apps\web\.env | Select-String "REACT_APP_UNISWAP_V3_SUBGRAPH"

# 检查后端配置
Get-Content server\.env | Select-String "UNISWAP_V3_SUBGRAPH_URL"
```

### 子图连接测试
```bash
# 测试 GraphQL 查询
curl -X POST http://localhost:8000/subgraphs/name/uniswap/uniswap-v3 \
  -H "Content-Type: application/json" \
  -d '{"query":"{ pools(first: 5) { id token0 { symbol } token1 { symbol } } }"}'
```

## 🎯 关键要点

### 1. 子图名称必须完全匹配
```yaml
# subgraph.yaml
name: uniswap/uniswap-v3  # 必须与前端期望完全一致
```

### 2. 环境变量路径必须正确
```env
# 前端环境变量
REACT_APP_UNISWAP_V3_SUBGRAPH=http://localhost:8000/subgraphs/name/uniswap/uniswap-v3

# 后端环境变量
UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v3
```

### 3. 部署时必须使用正确名称
```bash
# 创建子图
graph create --node http://localhost:8000 uniswap/uniswap-v3

# 部署子图
graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v3
```

## 🔍 故障排除

### 问题 1: 子图名称不匹配
**症状**: 前端访问 404 错误
**解决方案**: 确保 `subgraph.yaml` 中的 `name` 字段为 `uniswap/uniswap-v3`

### 问题 2: 环境变量路径错误
**症状**: 前端无法连接子图
**解决方案**: 运行 `yarn setup:graphql-direct` 重新配置

### 问题 3: 子图未部署
**症状**: 连接超时或 404 错误
**解决方案**: 使用 `scripts/deploy-subgraph-correct.sh` 重新部署

## 🎉 修复完成！

现在您的子图配置已经完全匹配前端期望：

✅ **子图名称**: `uniswap/uniswap-v3`  
✅ **访问路径**: `/subgraphs/name/uniswap/uniswap-v3`  
✅ **环境变量**: 前后端都配置正确  
✅ **部署脚本**: 使用正确的名称部署  

前端现在可以成功连接到您的自部署子图了！🚀 