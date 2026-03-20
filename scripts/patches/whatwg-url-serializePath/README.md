# whatwg-url serializePath 补丁源码

此目录为 **whatwg-url@9.1.0** 的本地修改副本，用于生成 `.yarn/patches/whatwg-url-npm-9.1.0-serializePath.patch`。

## 目的

- whatwg-url v9+ 移除了 `serializePath` 导出。
- jsdom 的 `Location.pathname` 仍依赖该 API，导致 Jest 中 `location.pathname` 报错：`whatwgURL.serializePath is not a function`。
- 本补丁在 whatwg-url 中恢复 `serializePath` 实现并导出，与 jsdom 兼容。

## 修改内容

1. **dist/url-state-machine.js**：新增 `serializePath(url)` 及 `module.exports.serializePath`。
2. **index.js**：新增 `exports.serializePath = urlStateMachine.serializePath`。

## 重新生成 patch

在仓库根目录执行（需保留 `node_modules/whatwg-url` 为未打补丁的原始版本）：

```bash
git diff --no-index node_modules/whatwg-url/dist/url-state-machine.js scripts/patches/whatwg-url-serializePath/dist/url-state-machine.js > part1.diff
git diff --no-index node_modules/whatwg-url/index.js scripts/patches/whatwg-url-serializePath/index.js > part2.diff
```

再将 diff 中路径改为相对包根（`a/dist/...`、`b/dist/...`、`a/index.js`、`b/index.js`），合并写入 `.yarn/patches/whatwg-url-npm-9.1.0-serializePath.patch`。

**注意**：不要直接修改 `node_modules` 中的包；只修改本目录下的副本。
