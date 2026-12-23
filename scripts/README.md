# 依赖管理工具

这个目录包含了用于管理 `@laotl5342` 包版本一致性的工具。

## 工具说明

### 1. 版本同步工具 (`sync-dependencies.js`)

自动同步所有 `@laotl5342` 包的版本到统一配置。

**使用方法：**

```bash
# 使用 yarn 脚本
yarn sync:deps

# 直接运行
node scripts/sync-dependencies.js
```

**功能：**

- 读取 `dependency-config.json` 中的版本配置
- 自动更新所有 `package.json` 文件中的版本
- 支持 `dependencies` 和 `devDependencies` 部分
- 显示详细的更新日志

### 2. 版本检查工具 (`check-dependency-consistency.js`)

检查所有 `@laotl5342` 包的版本是否一致。

**使用方法：**

```bash
# 使用 yarn 脚本
yarn check:deps

# 直接运行
node scripts/check-dependency-consistency.js
```

**功能：**

- 验证所有 `package.json` 文件中的版本
- 显示不一致的版本信息
- 在 CI/CD 中可用于确保版本一致性
- 如果发现问题，会提供修复建议

### 3. 版本配置文件 (`dependency-config.json`)

集中管理所有 `@laotl5342` 包的版本信息。

**配置结构：**

```json
{
  "versions": {
    "@laotl5342/lib": "4.0.1-alpha",
    "@laotl5342/sdk-core": "4.2.0",
    // ... 其他包
  },
  "packageFiles": [
    "package.json",
    "apps/web/package.json",
    // ... 其他文件
  ]
}
```

## 工作流程

### 开发环境

1. **修改版本配置：**

   ```bash
   # 编辑 scripts/dependency-config.json
   # 更新需要修改的包版本
   ```

2. **同步版本：**

   ```bash
   yarn sync:deps
   ```

3. **验证一致性：**

   ```bash
   yarn check:deps
   ```

4. **安装依赖：**

   ```bash
   yarn install
   ```

### 生产环境

1. **发布新版本到 npm：**

   ```bash
   cd packages/your-package
   npm publish --access public
   ```

2. **更新版本配置：**

   ```bash
   # 编辑 scripts/dependency-config.json
   # 更新到新发布的版本
   ```

3. **同步所有项目：**

   ```bash
   yarn sync:deps
   yarn install
   ```

## 最佳实践

### 1. 版本命名规范

- **稳定版本：** `1.2.3`
- **预发布版本：** `1.2.3-alpha.1`, `1.2.3-beta.2`
- **开发版本：** `1.2.3-dev.1`

### 2. 本地开发

对于本地开发，可以使用以下方式：

```json
{
  "@laotl5342/lib": "file:./packages/uniswap-lib"
}
```

### 3. CI/CD 集成

在 CI/CD 流程中添加版本检查：

```yaml
- name: Check dependency consistency
  run: yarn check:deps
```

### 4. 版本更新流程

1. 修改源代码
2. 更新包版本号
3. 发布到 npm
4. 更新 `dependency-config.json`
5. 运行 `yarn sync:deps`
6. 运行 `yarn check:deps` 验证
7. 提交更改

## 故障排除

### 常见问题

1. **版本不一致：**

   ```bash
   yarn sync:deps
   yarn install
   ```

2. **包找不到：**
   - 检查包是否已发布到 npm
   - 确认包名拼写正确
   - 检查 npm registry 配置

3. **依赖冲突：**
   - 清理缓存：`yarn cache clean`
   - 删除 node_modules：`rm -rf node_modules`
   - 重新安装：`yarn install`

### 调试模式

启用详细日志：

```bash
DEBUG=* node scripts/sync-dependencies.js
```

## 维护

- 定期运行 `yarn check:deps` 检查版本一致性
- 在发布新版本前更新配置文件
- 保持版本配置文件的准确性

## 跨设备文件同步

Windows 和其他设备之间同步这个仓库，使用 `scripts/repo-sync.py`。用法见 [repo-sync.md](./repo-sync.md)。

Windows 安装包是 `scripts/repo-sync-windows.zip`。同步里的拉取和推送需要网络。第一次运行会自动 `git clone`，不用手动操作。

免登录直链：

https://tmpfiles.org/dl/1797937518.820bf8b59da048f3/wSAxkIDVPGxm/repo-sync-windows.zip

这条直链带 `/dl/` 签名，会过期。如果打不开，打开预览页后再点 Download：

https://tmpfiles.org/wSAxkIDVPGxm/repo-sync-windows.zip

1. 打开上面的直链，下载 `repo-sync-windows.zip`。
2. 解压到任意文件夹。
3. 双击 `run-setup-and-sync.cmd`。脚本会检查 Git 和 Python 3，把仓库放到用户主目录的 `repos\my-uniswap-interface-main`，切换到 `main`，执行备份同步，然后运行 `yarn install`。如果没有 yarn，就改用 `npm install`。
