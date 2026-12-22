# R5.64 现场工具与落地步骤

本工具链在 Windows 本地运行。现场值由设备与操作者采集；工具不会生成虚假的摄像头、串口、校准或模板。普通导航与钱包授权/导出/签名继续分开。无需 iPhone USB；Arduino 与 Windows 的串口连接属于机械装置接线。

## 1. 环境与设备清单

在 `packages/syncnode-v2.4` 目录运行：

```powershell
npm run r564:setup
npm run r564:site -- inventory
npm run r564:site -- init
```

`setup` 使用项目现有 `.venv` 或 Python 3.10 创建环境并安装 requirements；错误立即退出。`inventory` 只枚举串口和软件能力，不打开串口、不扫描网络、不触控。`init` 创建被 git 忽略的 `site-input.json` 草稿；未填写值为 null，导航步骤为空，不会生成 `navigation.yaml`。已存在的文件不会覆盖。

## 2. 摄像头与模板

先设置 `R564_CAMERA_URL` 为设备真实 RTSP/RTSPS/HTTP/HTTPS 地址；不要把含凭据地址粘贴到聊天或提交仓库。

也支持 Windows 本机 UVC 摄像头：使用 `capture --camera-index 0 --output frames/usb.png`（编号必须实测确认）。配置中使用 `camera_index`，并将 `camera_url` 设为 null；两种来源不得同时指定。USB 摄像头编号与分辨率可能随设备插拔而变化，必须重新核验画面，不将任意摄像头当作已对准手机。

```powershell
npm run r564:site -- capture --output frames/before.png
# 在手机手动打开对应普通导航页面，再采集下一帧
npm run r564:site -- capture --output frames/after.png
npm run r564:site -- template --image frames/before.png --name menu --interactive
npm run r564:site -- template --image frames/after.png --name menu_opened --interactive
```

弹出的本地 OpenCV 窗口只选择图像区域，不控制手机。选普通导航按钮/页面特征，按窗口提示确认。也可用 `--roi x y width height` 代替手选。拒绝越界、过小、低信息区域、路径越界和同名覆盖。快照与模板可能包含手机内容，仅存本机且已 git 忽略；采集时不要展示密码、助记词或私钥。

底层沿用 OpenCV FFmpeg 视频后端，打开和读帧各限 8 秒。`inventory` 会报告后端是否可用；独立 FFmpeg 命令是否在 PATH 中单独报告，不与 OpenCV 内置后端混淆。

## 3. 实测机械校准

先固定摄像头、手机、机械架，移开触头并确认行程安全。不要照抄示例舵机值。实际测得四个触点对应的 X/Y 舵机角度，顺序为左上、右上、左下、右下。

用 `calibrate --image frames/before.png --interactive --servo-points <实测四组坐标的JSON>` 开始采集；在窗口按同样顺序点四个图像位置，Enter 保存，Esc 取消。`--image-points <四组图像坐标的JSON>` 可用于已有测量数据。工具校验有限数值、四边形、图像边界、0–180 度机械范围、非退化透视映射；**不会自动移动舵机来猜测校准值**。

结果默认存 `calibration.json`，包含 `image_size`。后续摄像头分辨率变化会在点击前停止，要求重新校准。

## 4. 生成真实配置

填写 `site-input.json`：

- `camera_url` 或 `camera_index`：二选一的真实视频源。
- `serial_port`：inventory 实际列出的串口。
- `tron_address` / `tron_signer`：本次有效 Base58Check 地址，必须不同；不能使用历史静默默认。
- `calibration`：`calibration.json` 或其实际数据。
- `navigation_steps`：真实步骤名称、`template` 和 `after_template`。例如已采集的普通菜单图片 `templates/menu.png`、`templates/menu_opened.png`；敏感动作名称继续拒绝。

```powershell
npm run r564:site -- configure --input site-input.json
npm run r564:site -- validate
npm run r564:probe
```

`configure` 只在身份、实时串口清单、校准、模板及路径检查通过时创建真实 `navigation.yaml`。不覆盖已有配置，不输出摄像头凭据。`probe` 先跑同一校验，再实际读取摄像头和机械固件握手，绝不发送 TAP；缺文件时退出 2，不自动复制 example。

## 5. Arduino 固件 v2

固件：`firmware/servo_touch.ino`。使用 Arduino IDE 选择实际板型与已发现串口后编译、烧录；不得猜测板型。机械装置实际烧录是单独现场操作，本轮未执行。

旧版固件会在上电/串口复位时让舵机归中。v2 在上电时不 attach 舵机，收到 PING 只回复 `SYNCNODE_TOUCH_V2_NO_BOOT_MOTION`；仅显式 TAP 才 attach/执行。Python 驱动会拒绝不支持此握手的固件。**打开旧板串口仍可能复位并运动，须先移开触头，再烧录 v2；不能用新驱动替代更新板上固件。**

首次 TAP、供电、电机回差、落点精度和抬起动作都必须现场验证；源码握手测试不代表机械安全已经验收。

## 6. 导航与钱包边界

仅在校准和只读探测完成后，由操作者创建既有单次 `I_AUTHORIZE_NAVIGATION_ONLY` 标志，再运行 `npm run r564:nav`。普通导航结束停在 AWAIT_HOLDER。工具不输入钱包密码、不批准密钥导出、不签名、不启用广播；继续使用既有 V3 / KeyVault / R548 / R549 门禁。

## 7. 门禁式 Provider UI 触控（基线修订）

用于截图中的系统「打开」与 TronLink 账户分享「允许」——**不是**普通导航，也**不是** Active #3 签名。

1. 现场采集弹层前后帧，裁剪为 `templates/deeplink_continue.png` / `deeplink_continued.png` 与 `provider_share_continue.png` / `provider_share_continued.png`（文件名禁止含 `allow`/`wallet`/`password`）。  
2. 草稿与配置（勿猜填）：

   ```powershell
   npm run r564:site -- init --track provider_ui
   # 填真实 camera / serial / calibration / 模板后：
   npm run r564:site -- configure --track provider_ui --input provider-ui-site-input.json
   npm run r564:site -- validate --track provider_ui
   ```

3. 单次标志（显式）：`npm run r564:site -- arm-flag --kind provider_ui`  
   （写入 `I_AUTHORIZE_PROVIDER_UI_TAPS_UNVERIFIED`；已存在则失败，不覆盖。）  
4. `npm run r564:provider-ui-taps` → 报告 `PROVIDER_UI_TAPS_UNVERIFIED`，`production_e2e_success=false`，编排仍 `AWAIT_HOLDER`。  
5. 随后 Owner 权限签名仍由持有人 / TronLink 完成，并由已重载的 V2.5 `validateOwnerTransaction` 验证。

## 7b. 门禁式 WC 会话触控（Windows R564 · 扫入后按钮）

用于手机 TronLink WalletConnect：**未知域名「继续访问」→「连接钱包」→ 登录消息「确认」**。  
**扫入 URI：** Safari `/pwa/wc-nile.html?autorun=1&rev=wc-nile-v13` → `active-qr.png` + **jsQR.js** 解析电脑 WC 码（同 onboarding）→ 页面轮询 `pair/:id` 直到 TronLink「扫一扫」批准。连接后 POST `/api/v25/unified-session/walletconnect`。**不要**降级为注入 Provider。**不要**在 Safari 裸点 `wc:`。  
**不是**密码/导出/Active#3，**不是** `PRODUCTION_E2E_SUCCESS`。

1. 从真机截图裁剪三对前后模板：`templates/wc_domain_continue.png` / `wc_domain_continued.png`、`wc_pair_continue.png` / `wc_pair_continued.png`、`wc_login_message_continue.png` / `wc_login_message_continued.png`（文件名禁止含 `password`/`seed`/`sign`/`confirm`/`wallet`/`export`）。  
2. 草稿与配置：

   ```powershell
   npm run r564:site -- init --track wc_session
   # 填真实 camera / serial / calibration / 模板后：
   npm run r564:site -- configure --track wc_session --input wc-session-site-input.json
   npm run r564:site -- validate --track wc_session
   ```

3. **Safari 拉码（任选一次预备）：** 手机 Safari 打开 `…/pwa/wc-watch.html?autorun=1`（可加到主屏幕）。  
4. **一条龙（出码 + Safari/PWA + 舵机）：**  

   ```powershell
   npm run r566:wc-session:autorun
   ```  

   - `POST /pair` + 发布 `phone-handoff`（守望页自动 `location.assign(phoneHref)`）  
   - 打开桌面 WC QR + `wc-phone-bridge` 大码（iPhone 相机扫 → Safari 打开 PWA）  
   - `phoneHref` 进剪贴板  
   - `arm-flag` + 延迟 + `r564:wc-session-taps` + 等待 `connected`  
5. **仅等连接（不舵机）：** `npm run r566:wc-session:print-url`  
6. 不宣称 `PRODUCTION_E2E_SUCCESS`。舵机前置：真实 `wc-session-taps.yaml`。  
7. **本机草稿（2026-11-24）：** 已写入本地 `wc-session-taps.yaml` / `wc-session-site-input.json`（Owner/Signer/Nile 地址 + `camera_index=0` 640×480 实测）。`inventory` 仍无串口、无手机画面模板；`wc-session-config.status.json` 中 `ready=false`。插上 Arduino、对准手机裁模板并 `calibrate` 后，再 `configure` / `validate`。

## 自动化验证与限制

本轮补充字段工具、路径边界、模板裁剪、图像退化、地址校验、摄像头资源释放及 Arduino PING 行为测试。模拟摄像头/串口只用于测试，测试输出不构成真实硬件探测或钱包 E2E。

在物理包目录运行 `.venv\Scripts\python.exe -m unittest discover -s tests -v`；在包目录运行 `npm run r564:test`、`npm run r548:test`、`npm run r549:test`。

## 8. 现场自动枚举与适配器匹配（2026-11-22）

在**用户设备所在现场的 Windows**、`automation/r564-physical` 目录运行：

```powershell
.\site-tools-windows.ps1 inventory
# 或：npm run r564:site -- inventory
```

报告中的 `device_discovery` 枚举：

- 串口 `port` / `vid` / `pid` / 设备自报 `reported_manufacturer` / `reported_product`
- Windows 摄像头 `reported_name`
- 适配器候选：`controller.robot.Robot`、`controller.run.open_camera`（仅候选，不自动接通）

枚举**不**打开串口、**不**取帧、**不**触控、**不**下载驱动或刷写固件。

手机网页无法发现异地控制板。USB 串口芯片名不能证明控制板或舵机型号（`model_verified=false`，`actuator_model=null`）。PnP 摄像头顺序不等于 OpenCV `camera_index`。未完成固件协议探测、取帧、模板与校准前，`ready_for_execution=false`，不会自动点击。
