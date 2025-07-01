# PowerShell 脚本：批量 fork 并克隆 Uniswap 相关仓库
$repos = @(
  "sdk-core",
  "v3-sdk",
  "v2-sdk",
  "v2-core",
  "v3-core",
  "v3-periphery",
  "universal-router",
  "permit2",
  "token-lists"
)
foreach ($repo in $repos) {
  Write-Host "↘️  Cloning and forking $repo ..."
  gh repo fork Uniswap/$repo --clone=true --remote=true
}
