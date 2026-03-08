# TypeORM Migration 执行说明（开发/生产环境通用）

## 环境变量准备

请确保在 `server/.env`（开发）或生产环境变量中配置以下内容：

```
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASS=你的数据库密码
DB_NAME=coinbase_db
```

## migration 执行步骤

### 1. 编译 TypeScript 源码

```shell
yarn build
```

### 2. 执行 migration

```shell
yarn typeorm-ts-node-commonjs migration:run -d ./dist/ormconfig.js
```

- 该命令会自动执行所有未应用的 migration 文件，升级数据库结构。
- **开发和生产环境均采用此命令，确保一致性。**

### 3. 常见问题排查

- 如遇数据库连接失败，请检查环境变量配置。
- 如遇 migration 类名报错，请确保 migration 类名和 name 字段均带有唯一时间戳。
- migration 文件和实体变更需一同提交代码仓库，生产部署时一并拉取和编译。

## 推荐流程

1. 本地开发：每次有表结构变更，先生成 migration 文件，执行上述命令验证无误后再提交。
2. 生产部署：拉取最新代码，执行上述命令自动升级数据库。

---
如有疑问请联系项目维护者。
