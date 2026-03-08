# 构建流程指南

## 构建原则

本项目采用 **根目录统一构建** 的最佳实践：

- ✅ **根目录统一构建**: 所有包通过 `yarn build` 统一构建
- ✅ **子包跳过构建**: 子包的 `prepare`/`prepack` 脚本跳过构建
- ✅ **CI/CD 根目录构建**: CI 只在根目录执行构建，不单独构建子包

## 构建流程

### 开发环境

```bash
# 1. 安装依赖
yarn install

# 2. 生成 Tamagui 类型 (自动执行)
yarn prebuild

# 3. 构建所有包
yarn build

# 4. 类型检查
yarn typecheck

# 5. 代码检查
yarn lint
```

### CI/CD 环境

```yaml
# .github/workflows/ci.yml
- run: yarn install --frozen-lockfile
- run: yarn prebuild  # 生成 Tamagui 类型
- run: yarn build     # 统一构建所有包
- run: yarn typecheck # 类型检查
- run: yarn lint      # 代码检查
```

## 包配置说明

### 子包 package.json

每个子包的 `prepare`/`prepack` 脚本都跳过构建：

```json
{
  "scripts": {
    "prepare": "echo 'Skipping prepare for package-name'",
    "prepack": "echo 'Skipping prepack build for package-name'",
    "build": "tsup src/index.ts --format cjs,esm --dts --clean"
  }
}
```

### 根目录 package.json

```json
{
  "scripts": {
    "prebuild": "yarn workspaces foreach -pt run tamagui || true",
    "build": "turbo run build",
    "typecheck": "turbo run typecheck",
    "lint": "turbo run lint"
  }
}
```

## 优势

1. **避免循环依赖**: 子包不自动构建，避免依赖顺序问题
2. **统一构建**: 所有包按正确顺序统一构建
3. **CI/CD 友好**: 只在根目录构建，简化 CI 配置
4. **缓存优化**: Turbo 智能缓存，提升构建速度

## 注意事项

- 子包的 `build` 脚本仍然存在，但只在根目录统一构建时调用
- `prebuild` 阶段自动生成 Tamagui 类型声明
- 所有包的类型声明都会正确生成和流转
