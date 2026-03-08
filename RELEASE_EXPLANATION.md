# RELEASE 文件说明

## 📋 文件概述

`RELEASE` 文件记录了 Uniswap Interface 的发布信息，包括：

- IPFS 部署哈希值
- 版本信息
- 更新日志
- 访问方式

## 🔍 详细解释

### 1. IPFS 部署哈希（IPFS Deployment Hashes）

#### CIDv0 和 CIDv1

```markdown
- CIDv0: QmYgGWW41t5rZ973ouoVCPSVJ7xSk1ouQS8hXJaVrwBydQ
- CIDv1: bafybeieztnrdyd2anpehiktteokw23mwgbjmnz42u4cpzosxjxignq2bf4
```

**什么是 CID？**

- **CID** = Content Identifier（内容标识符）
- 这是 IPFS（InterPlanetary File System）中文件的唯一标识符
- 类似于 Git 的 commit hash，用于唯一标识文件或目录的版本

**CIDv0 vs CIDv1：**

- **CIDv0**：旧版格式，以 `Qm` 开头，Base58 编码
- **CIDv1**：新版格式，以 `bafy` 开头，Base32 编码，更灵活
- 两者指向同一个内容，只是编码格式不同

**用途：**

- 用于在 IPFS 网络上访问特定的 Uniswap Interface 版本
- 确保用户访问的是正确的、不可篡改的版本
- 支持去中心化部署和访问

### 2. 官方托管地址

```markdown
The latest release is always mirrored at app.uniswap.org
```

**说明：**

- Uniswap Interface 的最新版本始终托管在 `app.uniswap.org`
- 这是官方的集中式托管地址
- 提供更快的访问速度和更好的用户体验

### 3. IPFS 网关访问

#### 通过 IPFS 网关访问

```markdown
https://bafybeieztnrdyd2anpehiktteokw23mwgbjmnz42u4cpzosxjxignq2bf4.ipfs.dweb.link/
```

**IPFS 网关的作用：**

- 允许通过 HTTP/HTTPS 访问 IPFS 内容
- 不需要安装 IPFS 客户端
- 提供浏览器友好的访问方式

**可用的网关类型：**

- **公共网关**：如 `ipfs.io`、`dweb.link`、`cloudflare-ipfs.com`
- **本地网关**：需要运行本地 IPFS 节点

#### 原生 IPFS 协议

```markdown
ipfs://QmYgGWW41t5rZ973ouoVCPSVJ7xSk1ouQS8hXJaVrwBydQ/
```

**说明：**

- 使用 `ipfs://` 协议直接访问
- 需要支持 IPFS 的浏览器（如 Brave）或 IPFS 客户端
- 真正的去中心化访问方式

### 4. 重要警告（localStorage 安全）

```markdown
**BEWARE**: The Uniswap interface uses localStorage to remember your settings
```

**localStorage 是什么？**

- 浏览器的本地存储机制
- 用于保存用户设置（如导入的代币列表、主题偏好等）
- **关键特点**：基于域名（origin）隔离

**为什么需要警告？**

1. **域名隔离**：不同的 IPFS 网关有不同的域名
   - `gateway1.ipfs.io` 和 `gateway2.ipfs.io` 被视为不同的域名
   - 用户在一个网关上的设置不会自动同步到另一个网关

2. **安全风险**：
   - 如果使用不安全的 IPFS 网关，可能存在数据泄露风险
   - 某些网关可能不强制 origin 分离，导致设置冲突

3. **最佳实践**：
   - **推荐**：使用官方托管地址 `app.uniswap.org`
   - **如果使用 IPFS 网关**：始终使用同一个网关，或使用强制 origin 分离的网关

### 5. 版本信息

```markdown
## 5.85.0 (2025-05-15)

### Features
- **web:** gracefully handle upgrade prompt rejection [prod] (#19757) b76e682
```

**版本号格式：**

- `5.85.0` = 主版本号.次版本号.修订号
- `(2025-05-15)` = 发布日期

**更新内容：**

- **web**: Web 应用的更新
- `gracefully handle upgrade prompt rejection`: 优雅处理升级提示的拒绝操作
- `[prod]`: 生产环境
- `(#19757)`: GitHub Issue/PR 编号
- `b76e682`: Git commit hash

## 🎯 实际应用

### 访问方式对比

| 方式 | 优点 | 缺点 | 适用场景 |
| **app.uniswap.org** | 快速、稳定、官方支持 | 需要信任中心化服务器 | 日常使用（推荐） |
| **IPFS 网关** | 去中心化、版本固定 | 速度可能较慢、localStorage 问题 | 特定版本访问 |
| **ipfs://协议** | 完全去中心化 | 需要特殊浏览器/客户端 | 高级用户 |

### 如何验证版本

1. **通过 IPFS 哈希验证**：

   ```bash
   # 计算文件的 IPFS 哈希
   ipfs add -r build/
   # 对比输出的哈希值是否与 RELEASE 文件中的一致
   ```

2. **通过浏览器检查**：
   - 访问 IPFS 网关链接
   - 检查页面源代码或网络请求
   - 验证资源文件的哈希值

### 为什么使用 IPFS？

1. **去中心化**：
   - 不依赖单一服务器
   - 提高可用性和抗审查能力

2. **版本固定**：
   - 每个版本有唯一的哈希
   - 用户可以访问特定的历史版本
   - 防止恶意修改

3. **分布式存储**：
   - 内容分布在多个节点上
   - 即使部分节点离线，内容仍可访问

4. **透明性**：
   - 哈希值公开，可验证
   - 任何人都可以验证内容的完整性

## 📝 相关概念

### IPFS（InterPlanetary File System）

- **定义**：点对点的分布式文件系统
- **特点**：内容寻址、去中心化、版本控制
- **应用**：Web3 应用、去中心化存储、内容分发

### CID（Content Identifier）

- **定义**：IPFS 中内容的唯一标识符
- **特点**：
  - 基于内容的哈希（content-based addressing）
  - 相同内容总是产生相同的 CID
  - 支持多种编码格式

### localStorage

- **定义**：浏览器提供的本地存储 API
- **特点**：
  - 基于域名（origin）隔离
  - 持久化存储（除非用户清除）
  - 容量限制（通常 5-10MB）

## 🔗 相关链接

- [IPFS 官方文档](https://docs.ipfs.io/)
- [Uniswap Interface 官方地址](https://app.uniswap.org)
- [MDN localStorage 文档](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
