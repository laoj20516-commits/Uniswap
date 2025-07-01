# 自动将当前 git commit hash 写入 .env 文件中的 REACT_APP_GIT_COMMIT_HASH

$commitHash = git rev-parse HEAD 2>$null
if (-not $commitHash) { $commitHash = "unknown" }

$envFile = ".env"
$envContent = Get-Content $envFile -Raw

if ($envContent -match "^REACT_APP_GIT_COMMIT_HASH=") {
    $envContent = $envContent -replace "^REACT_APP_GIT_COMMIT_HASH=.*", "REACT_APP_GIT_COMMIT_HASH=$commitHash"
    Set-Content $envFile $envContent
} else {
    Add-Content $envFile "REACT_APP_GIT_COMMIT_HASH=$commitHash"
}
