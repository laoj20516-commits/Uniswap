# 跨设备文件同步

`scripts/repo-sync.py` 用 Git 在 Windows 和其他设备之间同步这个仓库。它会自动拉取、推送，发现冲突就停下来，并写下备份和运行日志。

同步走的是当前仓库的 Git 远程，电脑和手机或其他电脑都先把仓库克隆下来，再运行同一套命令。

## 准备

- 已安装 Git
- 已安装 Python 3
- 当前目录是这个仓库的克隆
- `origin` 已指向同一个远程仓库

Windows 一键备份同步。把 `scripts/setup-and-sync.ps1` 放到任意目录，右键选择用 PowerShell 运行。脚本会检查 Git 和 Python 3，把仓库准备到用户主目录下的 `repos\my-uniswap-interface-main`，切换到 `cursor/repo-sync-script-9565`，然后执行备份同步。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-and-sync.ps1
```

如果已经在仓库目录里，也可以直接运行同步脚本:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\repo-sync.ps1 status
```

macOS、Linux，或 Windows 上的 Git Bash:

```bash
bash scripts/repo-sync.sh status
```

也可以直接运行:

```bash
python scripts/repo-sync.py status
```

## 常用命令

查看状态:

```powershell
.\scripts\repo-sync.ps1 status
```

一键同步。默认会先备份，再提交本地改动，然后拉取和推送:

```powershell
.\scripts\repo-sync.ps1 sync
```

只拉取:

```powershell
.\scripts\repo-sync.ps1 pull
```

只推送:

```powershell
.\scripts\repo-sync.ps1 push
```

只备份:

```powershell
.\scripts\repo-sync.ps1 backup
```

同步时不自动提交本地改动:

```powershell
.\scripts\repo-sync.ps1 sync --no-commit
```

## 冲突怎么处理

拉取时如果同一个文件两边都改过，脚本会:

1. 停止同步
2. 不推送
3. 在日志里列出冲突文件
4. 用退出码 `2` 结束

查看冲突文件:

```powershell
.\scripts\repo-sync.ps1 conflicts
```

手动改完冲突文件后:

```powershell
git add <冲突文件>
git commit
.\scripts\repo-sync.ps1 sync
```

如果要放弃这次合并，回到拉取前的状态:

```powershell
.\scripts\repo-sync.ps1 abort
```

脚本不会自动选择“保留我的”或“保留对方的”，避免把另一台设备的修改直接盖掉。

## 定时同步和备份

先查看将要安装的计划任务:

```powershell
.\scripts\repo-sync.ps1 schedule --every 30
```

Windows 上安装每 30 分钟同步一次:

```powershell
.\scripts\repo-sync.ps1 schedule --every 30 --install
```

只做定时备份:

```powershell
.\scripts\repo-sync.ps1 schedule --every 60 --task backup --install
```

备份文件在 `backups/repo-sync/`，默认保留最近 7 份。运行日志在 `logs/repo-sync.log`。这两个目录不会提交进 Git。备份会递归跳过 `node_modules`、`.git`、`dist`、`build`、`.cache`、`coverage`、`.next`、`vendor`、`tmp`、`temp` 等大目录，并跳过大于 50MB 的单个文件。目录遍历、文件读取和压缩会并行进行。遇到无法访问的符号链接时会跳过，并写入日志。

## 安全限制

- 不会强制推送
- 工作区还有未提交改动时，单独的 `pull` 和 `push` 会停止
- 自动提交会拒绝 `.env`、`.pem`、私钥这类文件
- 发现冲突时不会继续推送
