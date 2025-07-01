# Turbo 自动依赖管理实现

## 概述

本文档说明如何实现 Turbo 自动识别 server 对前端构建的依赖关系，确保在构建 server 时自动先构建前端。

## 实现步骤

### 1. 添加 workspace 依赖

在 `server/package.json` 中添加对前端应用的依赖：

```json
{
  "dependencies": {
    "@uniswap/interface": "workspace:*",
    // ... 其他依赖
  }
}
```

### 2. 配置 Turbo 任务依赖

在 `turbo.json` 中为 server 的 build 任务添加明确的依赖关系：

```json
{
  "tasks": {
    "server#build": {
      "inputs": [
        "yarn.lock",
        "package.json",
        "src/**.ts",
        "scripts/copy-web-build.js"
      ],
      "outputs": [
        "dist/**",
        "public/web/**"
      ],
      "dependsOn": [
        "@uniswap/interface#build"
      ]
    }
  }
}
```

### 3. 验证依赖关系

使用以下命令验证 Turbo 是否正确识别了依赖关系：

```bash
# 查看构建图
npx turbo build --dry-run --graph

# 只构建 server（会自动先构建前端）
npx turbo build --filter=server
```

## 构建流程

1. **Turbo 分析依赖**：Turbo 通过 `package.json` 中的 `workspace:*` 依赖和 `turbo.json` 中的 `dependsOn` 配置识别依赖关系
2. **自动构建顺序**：
   - 首先构建 `@uniswap/interface`（前端）
   - 然后构建 `server`
   - 在 server 构建过程中，`copy-web-build.js` 脚本将前端构建文件复制到 `server/public/web/`
3. **缓存优化**：Turbo 会缓存构建结果，如果前端没有变化，会跳过前端构建

## 优势

- **自动化**：无需手动管理构建顺序
- **缓存友好**：Turbo 智能缓存，避免重复构建
- **并行构建**：独立的包可以并行构建
- **依赖清晰**：依赖关系在配置中明确声明

## 故障排除

### 问题：JS chunk 文件路径错误

**症状**：错误信息显示路径为 `/www/wwwroot/appsuniswap.org/apps/web/build/static/js/`

**解决方案**：
1. 确保 `server/src/index.ts` 中的静态文件路径指向 `../public/web`
2. 确保 `copy-web-build.js` 脚本正确复制文件到 `server/public/web/`

### 问题：缺少导出函数

**症状**：`'refreshToken' is not exported from './csrf'`

**解决方案**：
在 `apps/web/src/utils/csrf.ts` 中添加缺失的导出：

```typescript
export async function refreshToken(): Promise<string | null> {
  clearCsrfToken();
  return await fetchCsrfToken();
}
```

## 最佳实践

1. **明确依赖**：在 `package.json` 中明确声明 workspace 依赖
2. **配置输出**：在 `turbo.json` 中配置正确的输入和输出路径
3. **测试构建**：定期运行 `npx turbo build --dry-run` 验证依赖关系
4. **监控缓存**：关注构建日志中的缓存命中情况

## 相关文件

- `server/package.json` - 添加 workspace 依赖
- `turbo.json` - 配置任务依赖关系
- `server/scripts/copy-web-build.js` - 复制前端构建文件
- `server/src/index.ts` - 静态文件服务配置 