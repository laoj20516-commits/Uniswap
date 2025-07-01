# 批量发布所有 fork 包到 npm（需先 npm login 并有 @laotl5342 权限）

$repos = @(
  "sdk-core", "v3-sdk", "v2-sdk", "v2-core", "v3-core", "v3-periphery", "universal-router", "permit2", "token-lists"
)

foreach ($repo in $repos) {
  $pkg = "$repo\package.json"
  if (Test-Path $pkg) {
    Write-Host "正在发布 $repo ..."
    Push-Location $repo
    npm publish --access public
    Pop-Location
    Write-Host "$repo 发布完成"
  } else {
    Write-Host "$pkg 不存在，跳过"
  }
}

Write-Host "所有包发布流程已执行完毕！"
