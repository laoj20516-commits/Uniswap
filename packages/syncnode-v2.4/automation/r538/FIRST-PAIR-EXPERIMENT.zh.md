# 无 USB 首次配对实验入口

沿用 R5.38 G0–G3 门禁，不启动钱包交易、iCTRL 备份导航、WDA 签名流水线或广播。无需用户手工提交系统版本；实际能力由工具与手机发现/配对结果验证。不保证任意系统支持设备主动配对。

## 已增加

- 项目隔离环境 `tools/.venv-wireless`，目标包锁定 `pymobiledevice3==11.61.1`，不依赖本机已失效的 Python 3.12 注册项。
- `npm run wireless:doctor`：检测上游 `remote pair-host` 命令、Tailscale 与在线 iPhone；只读取配对记录文件数量，不输出记录内容、密钥或其他 peer 信息。
- `npm run wireless:first-pair`：在本地终端使用上游命令启动 20 秒设备主动配对实验，30 秒硬超时；不通过公网 API 暴露此控制入口。配对短码仅在交互终端出现，不存入诊断 JSON。
- 即使工具、VPN 和已有记录都存在，G0 不同物理网络、G1 手机发现、G2 首次配对、G3 密钥握手依然保持 UNVERIFIED，直到取得真机证据。

## 安装及诊断

在包目录执行：

```powershell
& 'C:\Program Files\Python310\python.exe' -m venv tools/.venv-wireless
& './tools/.venv-wireless/Scripts/python.exe' -m pip install --timeout 90 'pymobiledevice3==11.61.1'
npm run wireless:doctor
npm run wireless:test
```

doctor 退出 2 表示前提不满足，并非配对成功。首配实验是上游协议的本机入口，不是已实现的跨网发现桥。Tailscale 不自动转发 mDNS；手机未加入可达网络、未发现主机时，停止在该门禁，不以 HTTPS 公网访问成功替代 Apple 发现。

## 真机仍需完成

1. 手机通过 Tailscale 或其他经验证通道与 Windows 可达；不能只依据“同账号”推断发现可用。
2. 手机具备设备主动配对能力，用户在开发者配对界面启动发现并确认短码。
3. 实际验证跨网发现桥，使手机看到 Windows 发布的 `_remotepairing-pairable-host._tcp`。当前未实现或出证；不把本机广播称作跨网成功。
4. 手机完成配对后验证新记录及握手，再研究 Runner 无线签名安装、DDI 和 iCTRL 通道。保留已有记录，不重置所有信任。

上游依据：

- <https://github.com/doronz88/pymobiledevice3/blob/master/pymobiledevice3/cli/remote.py>
- <https://github.com/OpenMinis/MinisSkills/blob/main/ios-dev/references/pairing.md>
- <https://github.com/OpenMinis/iCTRL#installation>

本实验入口只是可执行的主机端准备与诊断；尚未完成“无 USB、无 Mac、首次跨网络部署与自动控机”。
