# Yarn 升级到 4.4.1 说明

项目已配置为使用 Yarn 4.4.1（修复 TypeScript builtin 补丁 "Cannot apply hunk"）。

## 首次升级：下载 Yarn 4.4.1 到仓库

在项目根目录执行（使用当前已安装的 Yarn 拉取 4.4.1 并写入 `.yarn/releases/`）：

```bash
yarn set version 4.4.1
```

会生成 `.yarn/releases/yarn-4.4.1.cjs` 并更新 `package.json` / `.yarnrc.yml`。

## 之后

```bash
yarn install
```

重新安装依赖并更新 lockfile。Docker 构建会使用 `.yarn/releases/yarn-4.4.1.cjs`（见 `Dockerfile.backend`）。
