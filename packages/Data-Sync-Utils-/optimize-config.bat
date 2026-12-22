@echo off
echo ===== 数据同步工具集生产环境配置优化 =====
echo.
echo 此脚本将执行以下操作：
echo 1. 修复依赖版本冲突
echo 2. 清理缓存
echo 3. 重新安装依赖
echo 4. 重新编译合约
echo.
echo 正在检查依赖版本...

:: 检查 Node.js 版本
node -v > tmp_version.txt
set /p NODE_VERSION=<tmp_version.txt
del tmp_version.txt
echo 当前 Node.js 版本: %NODE_VERSION%

:: 检查包管理器
if exist yarn.lock (
    set PKG_MGR=yarn
    echo 检测到 yarn.lock，将使用 Yarn 作为包管理器
) else (
    set PKG_MGR=npm
    echo 将使用 NPM 作为包管理器
)

echo.
echo === 第 1 步：修复依赖版本冲突 ===
echo.

if "%PKG_MGR%"=="yarn" (
    echo 删除冲突的依赖...
    call yarn remove @nomicfoundation/hardhat-ethers @typechain/ethers-v6
    
    echo 安装兼容的依赖...
    call yarn add --dev @nomiclabs/hardhat-ethers@2.2.3 ethers@5.7.2
) else (
    echo 删除冲突的依赖...
    call npm uninstall @nomicfoundation/hardhat-ethers @typechain/ethers-v6
    
    echo 安装兼容的依赖...
    call npm install --save-dev @nomiclabs/hardhat-ethers@2.2.3 ethers@5.7.2
)

echo.
echo === 第 2 步：清理缓存 ===
echo.
call npx hardhat clean
if exist node_modules\.cache rmdir /S /Q node_modules\.cache

echo.
echo === 第 3 步：重新安装依赖 ===
echo.
if "%PKG_MGR%"=="yarn" (
    call yarn install
) else (
    call npm install
)

echo.
echo === 第 4 步：重新编译合约 ===
echo.
call npx hardhat compile

echo.
echo ===== 配置优化完成 =====
echo.
echo 环境现已配置为生产模式，ethers v5.7.2 和兼容的 hardhat-ethers 插件。
echo 您可以通过运行 "npx hardhat run scripts/check-factory.ts --network localhost" 来测试配置。
echo.