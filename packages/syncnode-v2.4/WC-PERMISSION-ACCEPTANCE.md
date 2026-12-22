# WalletConnect 会话权限集成验收

本轮复用已存在的 WalletConnect SignClient、RC2 钱包页、V2.5 Owner 工作流和统一防御网关。后端只使用 SDK 当前会话实际批准的 namespace 判断授权。账户、链、方法和事件保持联动，公开状态只显示当前绑定的账户与链。

## 在本机可复验

- WC-G01–G06：批准 TRON namespace、Mainnet/Nile、Base58Check 地址、方法、事件和到期时间。批准对象缺失、非法链或不匹配的账户均拒绝。
- WC-G07–G08：SDK 断开及过期信号清除有效会话。权限变化读取 SDK 当前记录，事件本身不能新增授权。账户或网络切换不自动改变既有 Owner。
- WC-G09：匹配的手机配对和 Owner 会话才显示同步；断开会清除配对状态。已建立的业务 Owner 会话仍按自身规则判断。
- WC-G10：方法权限在既有请求之前重新检查。测试使用模拟连接，不向钱包发送真实签名请求。
- WC-G14：防御网关仅接收到网络、权限变化枚举和会话有效性。没有配对 URI、WalletConnect topic、密钥、地址、签名或交易内容。实际签名响应仍留在原业务边界。

## 待复核

授权真机 TronLink Relay 会话及其扩展权限仍待实测。已存在的桌面执行门禁维持不变。WC-G11–G13 适用隔离模拟钱包和原授权撤销测试，WC-G15 需复核实际验收证据。WalletConnect 会话状态仅描述连接与批准的请求能力，交易结果、独立签名和手机离线执行需各自的证据。

参考：[WalletConnect Sign API](https://specs.walletconnect.com/2.0/specs/clients/sign)。
