# 多阶段构建 Dockerfile
FROM node:18-alpine AS builder

# 设置工作目录
WORKDIR /app

# 复制 package.json 文件
COPY package*.json ./
COPY yarn.lock ./

# 安装依赖
RUN yarn install --frozen-lockfile

# 复制源代码
COPY . .

# 构建前端（如果需要）
RUN cd ../apps/web && npm run build

# 复制前端构建文件到服务器目录
RUN node scripts/copy-web-build.js

# 构建服务器
RUN npm run build

# 生产阶段
FROM node:18-alpine AS production

# 安装生产依赖
RUN apk add --no-cache dumb-init

# 创建非 root 用户
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001

# 设置工作目录
WORKDIR /app

# 复制 package.json
COPY package*.json ./
COPY yarn.lock ./

# 只安装生产依赖
RUN yarn install --frozen-lockfile --production

# 从构建阶段复制构建产物
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./

# 设置环境变量
ENV NODE_ENV=production
ENV BACKEND_PORT=4000

# 切换到非 root 用户
USER nodejs

# 暴露端口
EXPOSE 4000

# 使用 dumb-init 启动应用
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:4000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })"
