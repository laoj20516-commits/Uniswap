# 已弃用

在 R5.64 版本中，来自 R5.63 的独立文件 `nile-read.mjs` **不再**是 Nile Active #3 的权威数据源。

请使用：

```bash
cd packages/syncnode-v2.4
npm run r564:nile
# 或
npm run r549:verify-permissions
```

现有的 `controller/pipeline.py` 文件已包含对 `automation/r564/nile-verify.mjs` 的调用。
