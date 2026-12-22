# 按模块存放链上/离线 fixture

在此目录下按**业务域**建子目录（如 `routing/`、`tokens/`、`pools/`），避免单一「全链数据中心」：

- **手写 JSON**：静态响应、Golden 文件、与链无关的配置。
- **录制片段**：从 nock 导出或手工裁剪的少量 HTTP 体（保持体积小、可审阅）。
- **Anvil 相关**：仓库级默认分叉高度见上级 **`../pinned-blocks.json`**；模块内也可放本域 `pinned-blocks.json`（仅数字与说明，不含密钥），与 `.env` / `ANVIL_FORK_BLOCK_NUMBER` 对照使用。

默认 `yarn test` 仍不访问公链；需要真实 EVM 语义时见上级目录 `README.md` 的 Anvil 分层。
