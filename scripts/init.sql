-- 创建 Graph Node 数据库用户和权限
CREATE USER graph_node WITH PASSWORD 'let-me-in';
CREATE DATABASE graph_node OWNER graph_node;
GRANT ALL PRIVILEGES ON DATABASE graph_node TO graph_node;

-- 创建扩展
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 设置时区
SET timezone = 'UTC'; 