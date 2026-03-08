# WEB-3643: Cross-Platform Localization Sharing

## 当前状态

- **Web** (`i18n-setup.tsx`): 预加载所有语言资源，使用 `initReactI18next`
- **Interface/Extension** (`i18n-setup-interface.tsx`): 按需懒加载语言，使用 `resourcesToBackend`
- **sharedConfig.ts**: 共享配置常量，供两套 setup 对齐使用

## 目标

确保 Web 与 Interface（浏览器扩展）使用一致的本地化上下文与配置，避免翻译/文案不一致。

## 后续改造建议

1. 让 `i18n-setup.tsx` 与 `i18n-setup-interface.tsx` 都从 `sharedConfig.ts` 读取基础配置
2. 统一 `LocalizationContextProvider` 的挂载位置（确保 Legacy TokenOptionItem 等均能访问）
3. 评估 Native 端（`utilities/device/locales.native.ts`）与 i18n 的集成方式
