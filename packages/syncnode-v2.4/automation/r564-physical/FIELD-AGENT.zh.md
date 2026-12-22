# Windows 现场代理

在用户现场 Windows 的本目录执行；没有 `.venv` 时先运行 `setup-environment-windows.ps1`。

```powershell
.\field-agent-windows.ps1 -Action Install
```

阅读安装提示后输入 `I_AUTHORIZE_FIELD_INVENTORY_ONLY`。安装到当前用户 `%LOCALAPPDATA%\SyncNode\R564FieldAgent`，限制目录访问权限，立即后台启动，并添加当前用户登录启动快捷方式。无需管理员权限。

每 30 秒枚举本地设备并原子写入 `status.json`。不打开串口、不采集照片、不触控、不签名、不广播、不开放网络端口。当前仅本地运行，远程配对与上报尚未实现，`remote_connected=false`。

```powershell
.\field-agent-windows.ps1 -Action Status
.\field-agent-windows.ps1 -Action Stop
.\field-agent-windows.ps1 -Action Start
.\field-agent-windows.ps1 -Action Uninstall
```

Stop 停止当前运行，保留登录启动；Uninstall 撤销授权并移除登录启动，保留报告。程序在当前枚举完成后退出，通常数秒，最长约 30 秒。

安装使用原工程 `.venv` 的 Python 和 pyserial，不要删除或移动该依赖目录。目前是源码部署，尚非独立安装 EXE。首次安装必须在现场电脑执行，手机网页不能静默安装；开发电脑上的运行结果不能代表用户现场设备已接通。设备枚举不等于机械触控或钱包 E2E。

2026-11-22 验证：Python 测试 53/53 通过，PowerShell 语法检查通过；当前 Windows 实际安装、后台进程及状态文件已核验。登录自启尚未通过注销重登录实测。
