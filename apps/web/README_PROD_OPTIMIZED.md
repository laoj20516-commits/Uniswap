# 一键生产优化说明

已集成自动化生产优化脚本 `scripts/optimize-production.js`，可一键检查并输出如下内容：

- 代码分割覆盖情况
- homepage 字段配置
- .env.production 环境变量安全
- 静态资源 hash 命名
- gzip 压缩覆盖率
- 依赖冗余检查
- 自动生成部署优化文档

## 使用方法

```shell
cd apps/web
node scripts/optimize-production.js
```

如需自动修复或批量插入代码分割、自动生成 gzip、依赖清理等，可根据脚本输出进一步操作。
