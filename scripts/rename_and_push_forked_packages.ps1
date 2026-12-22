# 更健壮的 PowerShell 脚本：使用 JSON 方式修改 name 字段，避免 -replace 报错

$utf8NoBomModule = Join-Path $PSScriptRoot "powershell\Utf8NoBom.ps1"
. $utf8NoBomModule

$repos = @(
  "sdk-core", "v3-sdk", "v2-sdk", "v2-core", "v3-core", "v3-periphery", "universal-router", "permit2", "token-lists"
)

foreach ($repo in $repos) {
  $pkg = "$repo\package.json"
  if (Test-Path $pkg) {
    Write-Host "正在处理 $pkg ..."
    # 用 JSON 方式安全修改 name 字段
    $json = Get-Content $pkg -Raw | ConvertFrom-Json
    $json.name = "@laotl5342/$repo"
    Write-Utf8NoBomJson -Path $pkg -InputObject $json -Depth 100
    Write-Host "已修改 name 字段为 @laotl5342/$repo"
    # git 提交并推送
    Push-Location $repo
    git add package.json
    git commit -m "chore: rename package to @laotl5342/$repo" | Out-Null
    git push
    Pop-Location
    Write-Host "已提交并推送 $repo"
  } else {
    Write-Host "$pkg 不存在，跳过"
  }
}

Write-Host "所有仓库处理完成！"
