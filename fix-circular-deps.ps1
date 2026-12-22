# 修复循环依赖问题
$utf8NoBomModule = Join-Path $PSScriptRoot "scripts\powershell\Utf8NoBom.ps1"
. $utf8NoBomModule

Write-Host "正在修复循环依赖问题..." -ForegroundColor Green

# 1. 修复 tsconfig 包
Write-Host "修复 tsconfig 包..." -ForegroundColor Yellow
$tsconfigContent = @'
{
  "name": "tsconfig",
  "version": "0.0.0",
  "files": [
    "base.json",
    "app.json",
    "expo.json",
    "nextjs.json",
    "storybook.json",
    "ui.json"
  ],
  "private": true
}
'@
Write-Utf8NoBomFile -Path "config\tsconfig\package.json" -Content $tsconfigContent
Remove-Item -Path "config\tsconfig\package-lock.json" -Force -ErrorAction SilentlyContinue

# 2. 修复 jest-presets 包
Write-Host "修复 jest-presets 包..." -ForegroundColor Yellow
$jestPresetsContent = @'
{
  "name": "jest-presets",
  "version": "0.0.0",
  "dependencies": {
    "ts-jest": "29.2.5"
  },
  "devDependencies": {
    "@testing-library/jest-native": "5.4.3",
    "babel-jest": "29.7.0",
    "jest-svg-transformer": "1.0.0",
    "jest-transform-stub": "2.0.0",
    "mem-storage-area": "1.0.3"
  },
  "license": "MIT",
  "private": true
}
'@
Write-Utf8NoBomFile -Path "config\jest-presets\package.json" -Content $jestPresetsContent
Remove-Item -Path "config\jest-presets\package-lock.json" -Force -ErrorAction SilentlyContinue

# 3. 修复 mobile/src 包
Write-Host "修复 mobile/src 包..." -ForegroundColor Yellow
$mobileSrcContent = @'
{
  "name": "src"
}
'@
Write-Utf8NoBomFile -Path "apps\mobile\src\package.json" -Content $mobileSrcContent
Remove-Item -Path "apps\mobile\src\package-lock.json" -Force -ErrorAction SilentlyContinue

Write-Host "修复完成! 建议执行以下命令重新安装依赖:" -ForegroundColor Green
Write-Host "1. yarn cache clean" -ForegroundColor Cyan
Write-Host "2. 删除 node_modules 目录: Remove-Item -Path node_modules -Recurse -Force" -ForegroundColor Cyan
Write-Host "3. 删除 yarn 缓存: Remove-Item -Path .yarn/cache -Recurse -Force" -ForegroundColor Cyan
Write-Host "4. 重新安装依赖: yarn install" -ForegroundColor Cyan
Write-Host "5. 之后尝试运行: yarn lfg" -ForegroundColor Cyan
