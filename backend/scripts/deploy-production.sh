#!/bin/bash

# 企业级生产环境部署脚本
set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 配置变量
APP_NAME="uniswap-backend"
DEPLOY_USER=${DEPLOY_USER:-"deploy"}
DEPLOY_HOST=${DEPLOY_HOST:-"your-server-ip"}
DEPLOY_PATH=${DEPLOY_PATH:-"/var/www/uniswap-backend"}
BACKUP_PATH=${BACKUP_PATH:-"/var/backups/uniswap-backend"}
PM2_CONFIG="ecosystem.config.cjs"

log_info "🚀 开始企业级部署 Uniswap 接口后端..."

# 1. 环境检查
log_info "📋 检查部署环境..."

# 检查必要环境变量
required_vars=("DEPLOY_HOST" "DB_HOST" "DB_PASS" "SESSION_SECRET" "DOMAIN")
missing_vars=()

for var in "${required_vars[@]}"; do
    if [ -z "${!var}" ]; then
        missing_vars+=("$var")
    fi
done

if [ ${#missing_vars[@]} -ne 0 ]; then
    log_error "缺少必要环境变量: ${missing_vars[*]}"
    log_info "请设置以下环境变量:"
    for var in "${missing_vars[@]}"; do
        echo "  export $var=your_value"
    done
    exit 1
fi

# 检查生产环境配置文件
if [ ! -f ".env.production" ]; then
    log_error ".env.production 文件不存在"
    log_info "请复制 env.production.template 为 .env.production 并配置实际值"
    exit 1
fi

log_success "环境检查通过"

# 2. 构建项目
log_info "🔨 构建生产版本..."

# 清理旧的构建文件
if [ -d "dist" ]; then
    rm -rf dist
    log_info "清理旧的构建文件"
fi

# 安装生产依赖
log_info "📦 安装生产依赖..."
npm ci --only=production

# 构建项目
log_info "🔨 构建项目..."
npm run build

# 验证构建结果
if [ ! -f "dist/index.js" ]; then
    log_error "构建失败: dist/index.js 不存在"
    exit 1
fi

log_success "项目构建完成"

# 3. 创建必要的目录
log_info "📁 创建必要的目录..."
mkdir -p logs
mkdir -p cache/pool-images
mkdir -p cache/token-images
mkdir -p cache/banner-images
mkdir -p backups

# 设置目录权限
chmod 755 logs
chmod 755 cache
chmod 755 backups

log_success "目录创建完成"

# 4. 数据库迁移
log_info "🗄️ 执行数据库迁移..."
if [ -f "dist/migration/runMigrations.js" ]; then
    NODE_ENV=production node dist/migration/runMigrations.js
    log_success "数据库迁移完成"
else
    log_warning "数据库迁移脚本不存在，跳过迁移"
fi

# 5. 备份当前版本（如果存在）
if pm2 list | grep -q "$APP_NAME"; then
    log_info "💾 备份当前版本..."
    BACKUP_NAME="backup-$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$BACKUP_PATH"
    
    # 停止当前应用
    pm2 stop "$APP_NAME" || true
    
    # 备份当前文件
    if [ -d "$DEPLOY_PATH" ]; then
        tar -czf "$BACKUP_PATH/$BACKUP_NAME.tar.gz" -C "$DEPLOY_PATH" .
        log_success "当前版本已备份到 $BACKUP_PATH/$BACKUP_NAME.tar.gz"
    fi
fi

# 6. 部署新版本
log_info "🚀 部署新版本..."

# 创建部署目录（如果不存在）
sudo mkdir -p "$DEPLOY_PATH"
sudo chown "$DEPLOY_USER:$DEPLOY_USER" "$DEPLOY_PATH"

# 复制文件到部署目录
cp -r dist/* "$DEPLOY_PATH/"
cp package.json "$DEPLOY_PATH/"
cp yarn.lock "$DEPLOY_PATH/" 2>/dev/null || cp package-lock.json "$DEPLOY_PATH/" 2>/dev/null
cp .env.production "$DEPLOY_PATH/.env"
cp "$PM2_CONFIG" "$DEPLOY_PATH/"

# 复制静态资源
cp -r public "$DEPLOY_PATH/" 2>/dev/null || true

# 设置文件权限
chmod 644 "$DEPLOY_PATH/.env"
chmod 755 "$DEPLOY_PATH"

log_success "文件部署完成"

# 7. 启动应用
log_info "🚀 启动应用..."

cd "$DEPLOY_PATH"

# 安装生产依赖
log_info "📦 安装生产依赖..."
npm ci --only=production

# 启动 PM2 应用
log_info "🔄 启动 PM2 应用..."
pm2 start "$PM2_CONFIG" --env production

# 保存 PM2 配置
pm2 save

# 设置 PM2 开机自启
pm2 startup

log_success "应用启动完成"

# 8. 健康检查
log_info "🏥 执行健康检查..."

# 等待应用启动
sleep 10

# 检查应用状态
if pm2 list | grep -q "$APP_NAME.*online"; then
    log_success "应用状态: 在线"
else
    log_error "应用启动失败"
    pm2 logs "$APP_NAME" --lines 20
    exit 1
fi

# 检查端口监听
PORT=$(grep "PORT=" .env | cut -d'=' -f2 || echo "4000")
if netstat -tlnp | grep -q ":$PORT "; then
    log_success "端口 $PORT 监听正常"
else
    log_warning "端口 $PORT 未监听，请检查应用配置"
fi

# 9. 清理
log_info "🧹 清理临时文件..."
cd - > /dev/null
rm -rf dist

# 10. 部署完成
log_success "🎉 企业级部署完成！"
log_info "应用信息:"
echo "  - 应用名称: $APP_NAME"
echo "  - 部署路径: $DEPLOY_PATH"
echo "  - 端口: $PORT"
echo "  - PM2 状态: $(pm2 list | grep $APP_NAME | awk '{print $10}')"

log_info "📊 监控命令:"
echo "  - 查看状态: pm2 status"
echo "  - 查看日志: pm2 logs $APP_NAME"
echo "  - 监控面板: pm2 monit"
echo "  - 重启应用: pm2 restart $APP_NAME"

log_success "🚀 部署脚本执行完成！" 