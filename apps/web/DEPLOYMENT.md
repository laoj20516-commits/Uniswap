# 前端生产部署最佳实践（自动生成）

## 1. 代码分割（Code Splitting）
- 路由、重型组件建议使用 `React.lazy` 或 `import()` 动态加载，减小主包体积。
- 检查路由和大组件，优先拆分。

## 2. Bundle 分析
- 推荐集成 `webpack-bundle-analyzer`，可视化分析依赖体积。
- 安装：`yarn add -D webpack-bundle-analyzer`
- 用法：在 `craco.config.js` 或 `webpack.config.js` 中集成 analyzer 插件。

## 3. Gzip/Brotli 压缩
- 推荐在构建产物目录自动生成 `.gz` 文件。
- 可用 `compression-webpack-plugin` 自动生成压缩包。
- 安装：`yarn add -D compression-webpack-plugin`

## 4. homepage 字段
- `package.json` 建议设置：
  ```json
  "homepage": "/"
  ```
  如部署到子路径，需改为实际路径。

## 5. 依赖与代码清理
- 定期运行 `depcheck` 检查未用依赖。
- 安装：`yarn add -D depcheck`
- 执行：`npx depcheck`

## 6. 静态资源缓存
- 构建产物文件名已带 hash，支持浏览器强缓存。

## 7. 环境变量与安全
- 检查 `.env.production`，确保无敏感信息，API 地址为线上环境。

## 8. 本地预览与部署
- 本地预览：`npx serve -s build`
- 推荐部署到 CDN/静态服务器，开启 gzip/br 压缩。

---
如需自动集成 bundle analyzer、gzip 压缩或代码分割示例，可继续告知。
