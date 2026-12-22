# SyncNode v1.4.1 — 独立离线路径检查器

本包将原 v1.4 路径语法类接入一个单独的 Android Activity。与原钱包模拟导出模块分开，既不定位钱包账户，也不处理密钥、助记词、Keystore 或资产。原 v1.4 ZIP 未修改；历史状态和校验记录保存在 evidence/。本包不是原工程的完整集成替代版。

## 测试

在有 Java 17 与 Python 3 的环境运行 `python3 tests/run.py`，验证实际 Android 源码目录中的 Java 类与 Python 实现的一致性。26 项用例仅验证 BIP44 风格的五级路径文本及范围，不代表通用 BIP32 解析或密码学派生验证。

## Android 构建

工程配置保留 AGP 8.7.3、compileSdk 35、targetSdk 35、minSdk 26。当前没有 Gradle Wrapper、SDK 或模拟器；未构建 APK，未进行 UI 实测。历史资源清单仅供参考，未核验或锁定上游版本。官方环境入口：<https://developer.android.com/studio> 和 <https://developer.android.com/build> 。

## 未验收

原应用集成、Android 构建与运行、Windows 图形程序、AOSP、上游锁定及独立复核均未完成。正式发布 BLOCKED。禁止将此包当成密钥派生或钱包备份工具。
