# Source Map（源映射）文件详解

## 📖 什么是 `.map` 文件？

`.map` 文件是 **Source Map（源映射）** 文件，用于在调试时将编译后的代码映射回原始源代码。

---

## 🎯 核心概念

### 简单理解

Source Map 就像是一个"翻译字典"：

- **编译后的代码**（如 `types.js`）→ 难以阅读和调试
- **原始源代码**（如 `types.ts`）→ 易于阅读和调试
- **Source Map**（如 `types.js.map`）→ 将两者关联起来

### 实际示例

在你的项目中：

```
types.ts（原始 TypeScript 源代码）
  ↓ 编译
types.js（编译后的 JavaScript 代码）
  ↓ 关联
types.js.map（Source Map 文件）
```

---

## 📋 文件内容解析

### types.js.map 文件内容

```json
{
  "version": 3,                    // Source Map 版本
  "file": "types.js",              // 编译后的文件
  "sourceRoot": "",                 // 源文件根目录
  "sources": ["types.ts"],          // 原始源文件
  "names": [],                      // 符号名称映射
  "mappings": ""                    // 位置映射（VLQ 编码）
}
```

### types.js 文件内容

```javascript
export {};
//# sourceMappingURL=types.js.map  ← 指向 Source Map 文件
```

---

## 🔍 字段说明

### 1. `version`

- **值**: `3`
- **说明**: Source Map 格式版本（当前是第 3 版）

### 2. `file`

- **值**: `"types.js"`
- **说明**: 编译后的文件名称

### 3. `sourceRoot`

- **值**: `""`
- **说明**: 源文件的根目录（空字符串表示相对路径）

### 4. `sources`

- **值**: `["types.ts"]`
- **说明**: 原始源文件数组（这里是 `types.ts`）

### 5. `names`

- **值**: `[]`
- **说明**: 符号名称映射数组（用于变量名、函数名等）

### 6. `mappings`

- **值**: `""`
- **说明**: 位置映射字符串（VLQ 编码，将编译后的位置映射到源代码位置）

---

## 🎨 实际用途

### 1. 调试支持

当你在浏览器或 Node.js 中调试时：

```javascript
// types.js（编译后的代码）
export {};
```

如果没有 Source Map：

- ❌ 调试器显示的是编译后的代码
- ❌ 难以理解，难以调试

有了 Source Map：

- ✅ 调试器显示的是原始 TypeScript 代码
- ✅ 可以直接在 `types.ts` 中设置断点
- ✅ 错误堆栈指向原始文件位置

### 2. 错误追踪

当代码出错时：

**没有 Source Map**：

```
Error at types.js:1:1
```

**有 Source Map**：

```
Error at types.ts:3:1
```

### 3. 开发体验

- ✅ 在浏览器 DevTools 中查看原始 TypeScript 代码
- ✅ 设置断点时直接定位到 TypeScript 文件
- ✅ 错误信息指向原始文件，而不是编译后的文件

---

## 🔧 如何生成 Source Map

### 构建配置

在 `packages/token-lists` 中，Source Map 在构建配置中启用：

#### tsup.config.ts

```7:7:packages/token-lists/tsup.config.ts
  sourcemap: true,
```

#### rollup.config.mjs

```14:14:packages/token-lists/rollup.config.mjs
      sourcemap: true,
```

```19:19:packages/token-lists/rollup.config.mjs
      sourcemap: true,
```

### 构建过程

```bash
# 构建时自动生成 Source Map
npm run build

# 生成的文件：
# - types.js（编译后的代码）
# - types.js.map（Source Map 文件）
```

---

## 📊 文件关系

### 完整的文件结构

```
packages/token-lists/src/
├── types.ts          ← 原始 TypeScript 源代码
├── types.js          ← 编译后的 JavaScript 代码
└── types.js.map      ← Source Map 文件（关联两者）
```

### 引用关系

```javascript
// types.js
export {};
//# sourceMappingURL=types.js.map  ← 指向 Source Map
```

```json
// types.js.map
{
  "sources": ["types.ts"],  ← 指向原始源文件
  "file": "types.js"        ← 指向编译后的文件
}
```

---

## 🎯 实际应用场景

### 1. 浏览器调试

在浏览器 DevTools 中：

1. 打开 Sources 面板
2. 可以看到原始的 `types.ts` 文件
3. 可以直接在 TypeScript 代码中设置断点
4. 错误堆栈指向原始文件位置

### 2. Node.js 调试

使用 Node.js 调试器：

```bash
node --inspect dist/index.js
```

调试器会：

- 显示原始 TypeScript 代码
- 错误堆栈指向 `types.ts` 而不是 `types.js`

### 3. 错误追踪

生产环境错误：

- 即使代码被压缩和混淆
- Source Map 仍然可以映射回原始代码
- 帮助快速定位问题

---

## ⚠️ 注意事项

### 1. 生产环境

**建议**：

- ✅ 开发环境：保留 Source Map
- ⚠️ 生产环境：考虑移除 Source Map（文件大小和安全）

### 2. 文件大小

Source Map 文件可能很大：

- 对于大型项目，Source Map 文件可能比源代码还大
- 但只在开发时使用，不影响生产代码大小

### 3. 安全性

Source Map 可能暴露源代码：

- 如果部署到生产环境，Source Map 可能暴露源代码
- 建议只在开发环境使用，或使用私有 Source Map 服务

---

## 🔄 Source Map 格式版本

### 版本历史

- **Version 1**: 最初的格式（已废弃）
- **Version 2**: 改进的格式（已废弃）
- **Version 3**: 当前标准格式（你看到的版本）

### Version 3 特点

- 更紧凑的映射格式（VLQ 编码）
- 支持多个源文件
- 更好的性能

---

## 💡 关键理解

### 1. Source Map 的作用

- **调试支持**：在调试时显示原始源代码
- **错误追踪**：错误堆栈指向原始文件
- **开发体验**：提升开发体验

### 2. 文件关系

```
types.ts（原始源代码）
  ↓ 编译
types.js（编译后的代码）
  ↓ 关联（通过 Source Map）
types.js.map（映射文件）
```

### 3. 何时使用

- ✅ **开发环境**：必须使用，提升调试体验
- ⚠️ **生产环境**：可选，根据需求决定

---

## 🎯 总结

### 这是什么？

**`types.js.map` 是 Source Map（源映射）文件，用于将编译后的 JavaScript 代码映射回原始 TypeScript 源代码。**

### 关键特点

1. **调试支持**：在调试时显示原始 TypeScript 代码
2. **错误追踪**：错误堆栈指向原始文件位置
3. **开发体验**：提升开发体验

### 文件内容

```json
{
  "version": 3,              // Source Map 版本
  "file": "types.js",        // 编译后的文件
  "sources": ["types.ts"],   // 原始源文件
  "mappings": ""             // 位置映射
}
```

### 实际应用

- ✅ 浏览器 DevTools 调试
- ✅ Node.js 调试
- ✅ 错误追踪和定位

**Source Map 是开发工具链的重要组成部分，让调试编译后的代码变得像调试原始代码一样简单！**
