# scripts/clean-install.ps1

Write-Host "🧹 清理所有 node_modules、.yarn/cache、yarn.lock..."

# 删除根目录文件夹
Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force .yarn\cache -ErrorAction SilentlyContinue
Remove-Item -Force yarn.lock -ErrorAction SilentlyContinue
Remove-Item -Force .pnp.cjs -ErrorAction SilentlyContinue
Remove-Item -Force .pnp.loader.mjs -ErrorAction SilentlyContinue

# 遍历 packages 和 apps 目录，删除子模块 node_modules
Get-ChildItem -Path "packages","apps","backend","config" -Recurse -Directory -Filter "node_modules" | ForEach-Object {
    Write-Host "🧹 删除 $_"
    Remove-Item -Recurse -Force $_.FullName -ErrorAction SilentlyContinue
}

# 删除所有 yarn.lock（如果子目录有）
Get-ChildItem -Path "packages","apps","backend","config" -Recurse -Filter "yarn.lock" | ForEach-Object {
    Write-Host "🧹 删除 $_"
    Remove-Item -Force $_.FullName -ErrorAction SilentlyContinue
}

Write-Host "📦 开始 yarn 安装..."
yarn install --immutable
