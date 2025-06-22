# 自动化生产优化建议

- 代码分割：建议所有大页面/组件使用 React.lazy 动态加载
- 静态资源：所有 JS/CSS 文件名带 hash，支持强缓存
- Gzip 压缩：建议所有 JS 生成 .gz 文件
- homepage 字段：package.json 设置为实际部署路径
- 环境变量：.env.production 不应包含本地地址
- 依赖清理：定期运行 depcheck 移除未用依赖
