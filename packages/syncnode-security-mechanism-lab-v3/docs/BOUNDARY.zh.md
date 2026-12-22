# 边界说明 — 为何独立于 R5.48 + V2.5

## 本平台做什么

- 用成熟上游组件研究 L01—L06 安全机制、信任边界、异常与防御有效性  
- 合成异常 / 受控故障 / 策略默认拒绝 / 形式化不变量（后续里程碑）  
- 独立证据与四队审批  

## 本平台不做什么

- 不替代 SyncNode 产品 Owner 授权、DeviceApproval 现场流程  
- 不实现「真实钱包绕过 / 密钥提取 / 未授权控制」利用链  
- 不把 Bypass Lab v1 的 F 门禁自动记为 v3.0 G 门禁 PASS  
- 不把 R548 Web Crypto GWC 结果记为本平台 FINAL  

## 与现有流程的衔接

| 现有资产 | 衔接方式 |
| --- | --- |
| `packages/syncnode-v2.4` | 产品路径继续；SMV Lab 独立包并行 |
| `packages/SyncNode-Bypass-Security-Lab-v1.0` | MS01 可参考其 UPSTREAM-MANIFEST，须重新固定 v3 Commit |
| `syncnode-v2.4/web/pwa/web-crypto` | L03 / U06 研究输入；生产绑定仍用 device-p256 / deposit |
