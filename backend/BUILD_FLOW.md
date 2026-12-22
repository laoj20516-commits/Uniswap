# 构建流程完整指南

## 概述

`yarn build` 现在实现了完整的自动化流程，包括前端文件复制、TypeScript 编译和配置文件处理。

## 完整流程

### 执行 `yarn build` 时的步骤

1. **复制前端构建文件** (`node scripts/copy-web-build.js`)
   - 检查 `apps/web/build` 目录是否存在
   - 清空 `server/public/web` 目录
   - 复制所有前端构建文件
   - 验证复制结果

2. **TypeScript 编译** (`tsc -p .`)
   - 编译所有 TypeScript 文件
   - 生成 JavaScript 文件到 `dist/` 目录
   - 生成源码映射文件

3. **复制 CSP 配置** (`node ../scripts/copy-csp.mjs`)
   - 复制 CSP 配置文件到 `server/public/csp.json`

## 验证构建结果

### 自动验证

```bash
yarn test-build
```

### 手动验证

检查以下文件是否存在：

- `public/web/index.html` - 前端入口文件
- `public/csp.json` - CSP 配置文件
- `dist/index.js` - 服务器入口文件
- `dist/ormconfig.js` - ORM 配置文件

## 部署流程

### 开发环境

```bash
# 1. 构建前端（如果需要）
cd apps/web && npm run build

# 2. 构建服务器（自动复制前端文件）
cd ../../server && yarn build

# 3. 启动开发服务器
yarn dev
```

### 生产环境

```bash
# 1. 完整构建
yarn build

# 2. 验证构建结果
yarn test-build

# 3. 启动生产服务器
yarn start:prod
```

### 一键部署

```bash
# 自动化部署（包含构建和启动）
yarn deploy:full
```

## 脚本说明

| 脚本 | 功能 | 使用场景 |
| ------ | ------ | ---------- |
| `yarn build` | 完整构建流程 | 生产环境构建 |
| `yarn copy-web` | 仅复制前端文件 | 开发时更新前端 |
| `yarn test-build` | 验证构建结果 | 部署前检查 |
| `yarn deploy:prepare` | 准备部署文件 | 手动部署 |
| `yarn deploy:full` | 完整部署流程 | 一键部署 |

## 环境区分

### 开发环境

- 运行时自动复制前端文件（如果不存在）
- 详细的日志输出
- 容错处理

### 生产环境

- 构建时完成文件复制
- 严格的文件检查
- 精简的日志输出

## 故障排除

### 常见问题

1. **前端文件未找到**

   ```
   ❌ Source directory not found: apps/web/build
   ```

   **解决方案**：先构建前端 `cd apps/web && npm run build`

2. **构建失败**

   ```
   ❌ Copy failed: ENOENT: no such file or directory
   ```

   **解决方案**：检查文件权限和路径

3. **TypeScript 编译错误**

   ```
   ❌ TypeScript compilation failed
   ```

   **解决方案**：修复 TypeScript 错误后重新构建

### 验证命令

```bash
# 检查构建结果
yarn test-build

# 检查文件结构
dir public\web
dir dist

# 检查服务器启动
yarn start:prod
```

## 最佳实践

1. **开发流程**
   - 修改前端代码后运行 `cd apps/web && npm run build`
   - 修改后端代码后运行 `yarn build`
   - 使用 `yarn dev` 进行开发

2. **部署流程**
   - 生产环境使用 `yarn build` 确保文件完整性
   - 部署前运行 `yarn test-build` 验证
   - 使用 `yarn start:prod` 启动生产服务

3. **CI/CD 集成**

   ```yaml
   - name: Build Application
     run: |
       cd apps/web && npm run build
       cd ../../server && yarn build
       yarn test-build
   ```

## 性能优化

- **构建时复制**：避免运行时 IO 开销
- **增量复制**：只复制变更的文件
- **并行处理**：大文件并行复制
- **缓存利用**：利用 Docker 层缓存

## 总结

`yarn build` 现在提供了完整的自动化构建流程：

✅ **前端文件复制** - 自动从 `apps/web/build` 复制到 `server/public/web`  
✅ **TypeScript 编译** - 编译所有 TypeScript 代码  
✅ **配置文件处理** - 复制必要的配置文件  
✅ **构建验证** - 提供验证脚本确保构建完整性  
✅ **环境适配** - 开发和生产环境的不同处理策略  

这个流程确保了开发和生产环境的一致性，简化了部署过程，提高了开发效率。
