# SyncNode 集成说明（不修改本 core 运行语义）

本目录为上游 **`@tronlink/core`（TL02）** 浅克隆 / vendored 副本，许可 **Apache-2.0**。

SyncNode **独立钱包扩展前端**位于同级目录：

[`../syncnode-wallet-extension/`](../syncnode-wallet-extension/)

- 消费本包作为 SDK（`file:../tronlink-extension-core`）。
- **不**把本包冒充为 Chrome Web Store TronLink UI。
- TL01（历史 `tronlink-extension`）仅作架构参考，**未**合入本目录。
- 扩展默认 Mock；广播关闭；前端 ≠ DeviceApproval / 持有人批准。

构建本 core（可选，需满足上游 Node/pnpm 引擎声明）：

```bash
pnpm install
pnpm run build
```

当前仓库内 `dist/` 可能已存在；扩展侧以探测导入为准，失败时 Popup 仍可在 Mock 下运行。
