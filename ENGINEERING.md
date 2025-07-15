# Engineering Guide

## 工程体系概览

本项目实现了完整的现代化 TypeScript/Monorepo/Web3 工程体系：

### 🛡️ 类型安全全链路

- **Tamagui**: 自动生成 `.tamagui/generated` 类型声明
- **SDK 包**: 统一的 `tsconfig.json` 配置，支持 CJS/ESM/类型声明
- **i18n**: 模板字符串调用，类型安全
- **Monorepo**: workspace 依赖自动类型流转

### ⚡ 构建自动化

- **tsup**: 统一构建工具，支持 CJS/ESM/类型声明
- **Turbo**: 智能缓存和并行构建
- **Monorepo**: workspace 依赖自动管理

### 🔄 CI/CD 友好

- **自动类型生成**: prebuild 阶段自动执行 `yarn tamagui`
- **自动校验**: CI 自动运行 typecheck、lint、test
- **自动发布**: 支持 semantic-release 自动发布

### 👥 协作规范

- **Husky**: Git hooks 自动执行 lint-staged
- **ESLint**: 统一的代码规范检查
- **Prettier**: 统一的代码格式化
- **TypeScript**: 严格的类型检查

## 快速开始

### 开发环境

```bash
# 安装依赖
yarn install

# 开发模式
yarn dev

# 类型检查
yarn typecheck

# 代码检查
yarn lint

# 格式化
yarn format:fix
```

### 构建

```bash
# 构建所有包
yarn build

# 构建特定包
yarn workspace ui build
```

### 测试

```bash
# 运行所有测试
yarn test

# 运行特定包测试
yarn workspace ui test
```

## 包结构

```
packages/
├── ui/                 # UI 组件库
├── permit2-sdk/        # SDK 包
├── utilities/          # 工具函数
└── ...

apps/
├── web/               # Web 应用
├── mobile/            # 移动应用
└── extension/         # 浏览器扩展
```

## 技术栈

- **构建工具**: tsup, turbo
- **类型系统**: TypeScript
- **UI 框架**: Tamagui
- **包管理**: Yarn Workspaces
- **代码规范**: ESLint, Prettier
- **Git Hooks**: Husky
- **CI/CD**: GitHub Actions

## 最佳实践

1. **类型安全**: 所有代码必须有类型声明
2. **构建一致性**: 使用统一的构建配置
3. **代码规范**: 提交前自动格式化
4. **测试覆盖**: 重要功能必须有测试
5. **文档完整**: 关键功能必须有文档 