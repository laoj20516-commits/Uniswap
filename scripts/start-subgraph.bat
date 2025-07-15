@echo off
echo 🚀 启动 Uniswap V3 本地子图服务...

REM 检查 Docker 是否运行
docker info >nul 2>&1
if errorlevel 1 (
    echo ❌ Docker 未运行，请先启动 Docker
    pause
    exit /b 1
)

REM 停止现有容器
echo 🛑 停止现有容器...
docker-compose -f docker-compose.subgraph.yml down

REM 启动子图服务
echo 🚀 启动子图服务...
docker-compose -f docker-compose.subgraph.yml up -d

echo ⏳ 等待服务启动...
timeout /t 10 /nobreak >nul

REM 检查服务状态
echo 📊 检查服务状态...
docker-compose -f docker-compose.subgraph.yml ps

echo.
echo ✅ 子图服务启动完成！
echo.
echo 📊 服务地址：
echo    GraphQL API: http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local
echo    GraphiQL IDE: http://localhost:8001
echo    IPFS Gateway: http://localhost:8080
echo    PostgreSQL: localhost:5432
echo.
echo 🔍 查看日志：
echo    docker-compose -f docker-compose.subgraph.yml logs -f
echo.
echo 🛑 停止服务：
echo    docker-compose -f docker-compose.subgraph.yml down
echo.
pause 