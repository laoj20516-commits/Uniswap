# 前端完整源码从哪里来？

## 结论（可核验）

| 目标 | GitHub 是否有完整源码 | 本地路径 |
| --- | --- | --- |
| **Chrome 扩展前端 UI**（Popup / 注入脚本） | **有** → [TronLink/tronlink-extension](https://github.com/TronLink/tronlink-extension)（**TL01**） | `tronlink-extension/` |
| **官网 <https://www.tronlink.org/>** | **没有公开仓库**（[issue #342](https://github.com/TronLink/tronlink-extension/issues/342)）；可镜像**现网构建产物** | `tronlink-org-lab/`（`scripts/sync-official-mirror.ps1`） |
| **商店现网 4.11.2 扩展壳** | **没有**与商店包一致的完整源码 | — |
| **钱包核心 SDK** | **有** → TL02 `tronlink-extension-core` | `tronlink-extension-core/` |
| **DApp 连接 UI（Adapter）** | **有** → [tronweb3/tronwallet-adapter](https://github.com/tronweb3/tronwallet-adapter)（U02） | `tronwallet-adapter/` |

因此：**能从 GitHub 直接克隆的「完整前端界面」= TL01 扩展 monorepo（`packages/popup` 等），不是 tronlink.org 官网站。**

## 本机已执行

1. `tronlink-extension`：完整历史（unshallow）+ 检出较新公开 UI 分支 `feature/v3.2.7`（约 2020-01，相对 `develop` 尖端更完整）。
2. `tronwallet-adapter`：浅克隆，供 DApp Connect / 登录组件参考。
3. Lab 镜像站 `tronlink-org-lab/`：仅在官网**未开源**时的视觉占位，**不能**替代官方源码。

## 构建（TL01）

在 monorepo **外**拷贝构建（父仓 `packageManager: yarn@4` 会拦截 Yarn 1）：

```bash
# 示例：D:/tmp/tl01-frontend-build（已验证）
# Yarn 1.22 + Node 18 + NODE_OPTIONS=--openssl-legacy-provider
# resolutions: node-sass → sass@1.69.5 ；yarn install --ignore-engines --ignore-scripts
yarn workspace @tronlink/popup run build
# 产物：packages/popup/build → 本机已 serve http://127.0.0.1:4175
```

`yarnBuild.status` = `POPUP_BUILD_OK_OUT_OF_TREE`（见 `TL01-CLONE-STATUS.json`）。整仓 `lerna` 全量 build / 商店 4.11.2 壳 **未**宣称 PASS。

## 门禁

`FINAL_RELEASE=BLOCKED` · 公开旧前端 ≠ 生产授权 · 广播默认关。
