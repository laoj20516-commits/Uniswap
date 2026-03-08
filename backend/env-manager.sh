#!/bin/bash

# 环境变量管理脚本
ENV_FILE="/www/wwwroot/appsuniswap.org/server/.env"

echo "=== 环境变量管理器 ==="

# 创建 .env 文件如果不存在
if [ ! -f "$ENV_FILE" ]; then
    echo "创建 .env 文件..."
    cp env.example .env
fi

# 函数：设置环境变量
set_env_var() {
    local key=$1
    local value=$2
    local comment=$3
    
    # 检查变量是否已存在
    if grep -q "^${key}=" "$ENV_FILE"; then
        # 更新现有变量
        sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
        echo "✅ 更新 ${key}=${value}"
    else
        # 添加新变量
        if [ ! -z "$comment" ]; then
            echo "" >> "$ENV_FILE"
            echo "# ${comment}" >> "$ENV_FILE"
        fi
        echo "${key}=${value}" >> "$ENV_FILE"
        echo "✅ 添加 ${key}=${value}"
    fi
}

# 函数：获取环境变量
get_env_var() {
    local key=$1
    local value=$(grep "^${key}=" "$ENV_FILE" | cut -d'=' -f2-)
    echo "$value"
}

# 函数：显示当前配置
show_config() {
    echo ""
    echo "=== 当前环境配置 ==="
    echo "域名: $(get_env_var 'DOMAIN')"
    echo "端口: $(get_env_var 'PORT')"
    echo "数据库: $(get_env_var 'DATABASE_HOST'):$(get_env_var 'DATABASE_PORT')"
    echo "Redis: $(get_env_var 'REDIS_HOST'):$(get_env_var 'REDIS_PORT')"
    echo ""
}

# 主菜单
while true; do
    echo ""
    echo "请选择操作:"
    echo "1. 设置域名"
    echo "2. 设置数据库配置"
    echo "3. 设置 Redis 配置"
    echo "4. 设置安全配置"
    echo "5. 显示当前配置"
    echo "6. 重启服务器"
    echo "7. 退出"
    echo ""
    read -p "请输入选项 (1-7): " choice
    
    case $choice in
        1)
            echo ""
            echo "=== 设置域名 ==="
            read -p "请输入域名 (例如: https://appsuniswap.org): " domain
            if [ ! -z "$domain" ]; then
                set_env_var "DOMAIN" "$domain" "域名配置"
                set_env_var "REACT_APP_DOMAIN" "$domain" "React 应用域名"
                echo "域名配置已更新"
            fi
            ;;
        2)
            echo ""
            echo "=== 设置数据库配置 ==="
            read -p "数据库主机 (默认: localhost): " db_host
            read -p "数据库端口 (默认: 5432): " db_port
            read -p "数据库用户名 (默认: postgres): " db_user
            read -p "数据库密码: " db_pass
            read -p "数据库名称 (默认: coinbase_db): " db_name
            
            set_env_var "DATABASE_HOST" "${db_host:-localhost}" "数据库主机"
            set_env_var "DATABASE_PORT" "${db_port:-5432}" "数据库端口"
            set_env_var "DATABASE_USERNAME" "${db_user:-postgres}" "数据库用户名"
            set_env_var "DATABASE_PASSWORD" "$db_pass" "数据库密码"
            set_env_var "DATABASE_NAME" "${db_name:-coinbase_db}" "数据库名称"
            set_env_var "DATABASE_URL" "postgresql://${db_user:-postgres}:$db_pass@${db_host:-localhost}:${db_port:-5432}/${db_name:-coinbase_db}" "数据库连接URL"
            echo "数据库配置已更新"
            ;;
        3)
            echo ""
            echo "=== 设置 Redis 配置 ==="
            read -p "Redis 主机 (默认: 127.0.0.1): " redis_host
            read -p "Redis 端口 (默认: 6379): " redis_port
            read -p "Redis 密码 (可选): " redis_pass
            read -p "Redis 数据库 (默认: 0): " redis_db
            
            set_env_var "REDIS_HOST" "${redis_host:-127.0.0.1}" "Redis 主机"
            set_env_var "REDIS_PORT" "${redis_port:-6379}" "Redis 端口"
            set_env_var "REDIS_PASSWORD" "$redis_pass" "Redis 密码"
            set_env_var "REDIS_DB" "${redis_db:-0}" "Redis 数据库"
            echo "Redis 配置已更新"
            ;;
        4)
            echo ""
            echo "=== 设置安全配置 ==="
            read -p "会话密钥 (至少32字符): " session_secret
            read -p "API 密钥 (可选): " api_key
            read -p "Uniswap X API 密钥 (可选): " uniswap_api_key
            
            if [ ! -z "$session_secret" ]; then
                set_env_var "SESSION_SECRET" "$session_secret" "会话密钥"
            fi
            if [ ! -z "$api_key" ]; then
                set_env_var "API_KEY" "$api_key" "API 密钥"
            fi
            if [ ! -z "$uniswap_api_key" ]; then
                set_env_var "UNISWAP_X_API_KEY" "$uniswap_api_key" "Uniswap X API 密钥"
            fi
            echo "安全配置已更新"
            ;;
        5)
            show_config
            ;;
        6)
            echo ""
            echo "=== 重启服务器 ==="
            pm2 restart uniswap-server
            pm2 save
            echo "服务器已重启"
            ;;
        7)
            echo "退出环境变量管理器"
            exit 0
            ;;
        *)
            echo "无效选项，请重新选择"
            ;;
    esac
done 