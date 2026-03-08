# Protobuf ESM/CJS 模块兼容性指南

## 问题原因

### 1. **模块系统差异**

- **ESM (ES Modules)**: 使用 `import/export`，Node.js 原生支持
- **CJS (CommonJS)**: 使用 `require/module.exports`，Node.js 传统模块系统

### 2. **@bufbuild/protobuf 的双重构建**

`@bufbuild/protobuf` 同时提供 ESM 和 CJS 版本：

```json
{
  "exports": {
    ".": {
      "import": "./dist/esm/index.js",   // ESM 版本
      "require": "./dist/cjs/index.js"   // CJS 版本
    }
  }
}
```

### 3. **TypeScript 类型检查的问题**

当 TypeScript 进行类型检查时：

- 可能同时看到 ESM 和 CJS 的类型定义
- 两个版本的 `Message` 接口在类型系统中被视为不同的类型
- 导致 `PartialMessage<T>` 的类型约束 `T extends Message<T>` 无法通过

### 4. **项目配置**

```json
// server/package.json
{
  "type": "module"  // 使用 ESM
}

// server/tsconfig.json
{
  "module": "NodeNext",
  "moduleResolution": "NodeNext"
}
```

## 解决方案

### 方案 1: 使用类型断言（推荐，已实现）

创建辅助类型来绕过类型约束：

```typescript
// server/src/utils/protobufTypes.ts
import type { Message, PartialMessage } from '@bufbuild/protobuf'

export type PartialMessageCompat<T> = PartialMessage<T & Message<any>>
```

**为什么这样做是安全的？**

- Protobuf 生成的所有类型都实现了 `Message` 接口
- 运行时行为与 `PartialMessage` 完全一致
- 只是绕过 TypeScript 的类型检查约束

### 方案 2: 配置 TypeScript 只使用 ESM 类型

在 `tsconfig.json` 中添加：

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "types": []  // 明确指定类型
  }
}
```

但这可能影响其他依赖的类型检查。

### 方案 3: 使用 `skipLibCheck`（已启用）

```json
{
  "compilerOptions": {
    "skipLibCheck": true  // 跳过 node_modules 的类型检查
  }
}
```

这可以避免类型错误，但会失去一些类型安全性。

## 正确的使用方法

### 1. 导入辅助类型

```typescript
import type { PartialMessageCompat } from '../utils/protobufTypes.js'
```

### 2. 在函数签名中使用

```typescript
export async function getExploreStatsService(
  request?: PartialMessageCompat<ExploreStatsRequest>
): Promise<ExploreStatsResponse> {
  // ...
}
```

### 3. 在路由层使用

```typescript
let requestData: PartialMessageCompat<ExploreStatsRequest> = {}
```

## 运行时行为

- `PartialMessageCompat<T>` 在运行时与 `PartialMessage<T>` 完全相同
- 都是普通的 JavaScript 对象，所有字段都是可选的
- ConnectRPC 的 JSON 编码可以正确处理这两种类型

## 最佳实践

1. ✅ **使用 `PartialMessageCompat`** - 统一使用辅助类型
2. ✅ **保持类型安全** - 仍然使用 `@bufbuild/protobuf` 的类型系统
3. ✅ **文档化** - 在代码注释中说明为什么使用辅助类型
4. ❌ **不要直接使用 `Partial`** - 失去 protobuf 类型系统的优势
5. ❌ **不要禁用类型检查** - 保持类型安全性

## 未来改进

如果 `@bufbuild/protobuf` 或 TypeScript 解决了模块系统兼容性问题，可以：

1. 移除 `PartialMessageCompat` 辅助类型
2. 直接使用 `PartialMessage<T>`
3. 更新所有使用辅助类型的代码
