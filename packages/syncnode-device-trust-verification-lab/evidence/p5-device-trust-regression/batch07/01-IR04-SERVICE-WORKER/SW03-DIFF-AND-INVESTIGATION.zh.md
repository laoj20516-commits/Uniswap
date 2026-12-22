# B07-02 IR04 Service Worker 漂移调查（作者侧 REPORTED；SW10 独立复核未执行）

**约束遵守：** 未覆盖旧哈希、未删除差异记录、未把 `web/pwa-dist/service-worker.js` 恢复为基线内容。重建仅写入本目录 `SW06-REBUILD-STAGING/`。

## 哈希对照

| 对象 | SHA-256 | 来源 |
| --- | --- | --- |
| Batch03 冻结基线 | `cde6861a79f6eecc745a87569137e084f02f37eaee2526cfaa942e29512f2408` | `ST01-tree-hashes-AFTER-batch03.sha256` → `web\pwa-dist\service-worker.js` |
| Batch07 捕获的当前文件 | `22d8bf26b86f18b622f23c814669fd83a370a8c5888eb2da6544125395bf2d7f` | `CURRENT-service-worker.js`（mtime 2026-12-18 02:18:27 本地 / builtAt 2026-12-17T18:18:04.768Z） |
| 本批隔离重建 | `821a8452bdcb1a20cd20956b257a48628670a57feab1a193ebf65910a4a7a543` | `SW06-REBUILT-service-worker.js` |
| 经典源 `web/pwa/service-worker.js` | `95e4a350d13a6691b79a81727b9d2fecc72aec44a8dc97ced7afbc4aa455385c` | **与 Batch03 同哈希，未漂移** |

基线**内容**未定位：`web/pwa-dist/` 在 `.gitignore` 中；无 `pwa-dist-prev`；git 不跟踪该文件。SW02 仅冻结哈希，不伪造基线正文。

## SW04 工具版本

见 `SW04-BUILD-TOOL-VERSIONS.json`：声明 `vite ^6.0.7` / `vite-plugin-pwa ^0.21.1` / `workbox-precaching ^7.3.0`；已安装 `vite 6.4.6` / `vite-plugin-pwa 0.21.2` / workbox `7.4.1`；有 lockfile。

## SW05 构建输入

- Vite 配置：`web/pwa-vite/vite.config.js`（`injectManifest`，`globPatterns: **/*.{js,css,html,png,json,...}`，输出 `service-worker.js`）。
- 入口 SW 源：`web/pwa-vite/src/service-worker.js`（Workbox）；与经典手写 `web/pwa/service-worker.js` **不是同一文件**。
- `prebuild`：`sync-public-from-pwa.mjs` 从 `web/pwa` 同步到 `public/`（56 文件）。
- 安全构建包装：`scripts/pwa-vite-build-safe.mjs`（staging → 成功才替换 `pwa-dist`）。

## SW06 / SW07 可重复构建

- 在证据目录隔离重建（`SYNCNODE_PWA_DIST_OUT` 指向本目录 staging），**未修改** `web/pwa-dist`。
- 重建产物 ≠ 当前文件：precache 58 项中仅 `syncnode-pwa-vite.json` 的 revision 不同（该 marker 含 `builtAt` 时间戳 → 每次构建内容哈希变化 → 整份 SW 哈希变化）。
- 重建产物 ≠ Batch03 基线（预期：输入树与时间戳均已变化；且基线正文不可恢复）。

## SW08 缓存策略

当前 dist SW（Workbox 7.4）：

- precache 名单约 58 项（含资源 revision）；一条 hashed asset `assets/index-BDgXYrO8.js`（revision null，文件名自带 hash）。
- runtime cache 名：`syncnode-pwa-vite-runtime-v1`；对 `/pwa/` GET 做 cache-on-success，排除 pairing-image / session/auth/token/keystore 等敏感路径与 `authorization` / `no-store|private`。
- 经典源 SW 仍为手写 `syncnode-device-pwa-v58-vue-shell-a2` + 固定 FILES 列表——**未改**；生产静态挂载若优先 `pwa-dist`，则以 Workbox 版为准（既有 R558 文档已记载 dist vs classic 漂移风险）。

## SW09 是否“预期构建漂移”

**判定：是预期构建产物漂移，不是 Batch06 源码改动引入的逻辑回归。**

证据链：

1. `web/pwa-dist/` **被 gitignore**，本就不在版本控制内；IR04 把它列入 tree-hash 会使每次合法 `pwa:vite:build` 都显示“漂移”。
2. 触发源（终端 `13.txt`）：操作者执行 `npm run stack:restart:pwa` → 调用 `pwa:vite:build` → 成功写入 `web/pwa-dist`（与 CURRENT mtime / `builtAt` 一致）。
3. Batch06 改动列表（`BATCH06-CHANGED-FILES-SHA256.txt`）**不含**任何 `web/pwa*` / `pwa-vite` 文件。
4. 同机再次隔离重建仍因 marker 时间戳无法字节级复现——说明该文件**天然非固定哈希**。

## SW10 / IR04 更新建议（作者侧；待独立复核）

| 建议 | 说明 |
| --- | --- |
| IR04 状态 | 记为 `REPORTED_EXPECTED_BUILD_ARTIFACT_DRIFT`（1 文件），**不要**通过恢复文件或改写 Batch03 哈希制造一致 |
| 门禁 | 可将“gitignore 构建产物”从 server/web 源码完整性门禁中**单独列类**；源码树（`server/`、`web/pwa/` 手写源、非 dist）仍按字节哈希 |
| 独立复核 | 复核人应重跑 SW01–SW07 脚本/步骤，确认未恢复文件；作者不可代签 |

## 产物清单

- `SW01-CURRENT-SHA256.txt` / `CURRENT-service-worker.js`
- `SW02-BASELINE-HASH-FROM-BATCH03.txt` / `SW02-BASELINE-CONTENT-STATUS.txt`
- `SW03-DIFF-AND-INVESTIGATION.zh.md`（本文件）
- `SW04-BUILD-TOOL-VERSIONS.json`
- `SW06-REBUILD.log` / `SW06-REBUILD-STAGING/` / `SW06-REBUILT-service-worker.js`
- `SW07-REBUILD-COMPARE.json`
- `SW08-CURRENT-PRECACHE-MANIFEST.json`
