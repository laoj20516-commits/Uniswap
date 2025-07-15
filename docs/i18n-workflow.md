# 国际化工作流程指南

## 📋 概述

本项目采用**全自动化国际化工程体系**，包含自动检查、修复、PR 评论、Webhook 同步等功能，确保翻译文件质量和团队协作效率。

## 🚀 快速开始

### 日常开发流程

1. **开发新功能时**
   ```bash
   # 添加新的翻译 key（在代码中使用）
   t('new.feature.title')
   ```

2. **提交代码前**
   ```bash
   # 自动检查（pre-commit hook 会自动运行）
   yarn i18n:check
   yarn i18n:key-diff
   ```

3. **发现翻译问题时**
   ```bash
   # 一键修复常见问题
   yarn i18n:fix
   ```

### 翻译管理流程

1. **从 Crowdin 同步翻译**
   ```bash
   # 安全同步（包含自动检查）
   yarn i18n:download:safe
   ```

2. **手动检查翻译质量**
   ```bash
   # 检查 JSON 语法
   yarn i18n:check
   
   # 检查 key 一致性
   yarn i18n:key-diff
   ```

## 🛠️ 可用命令

| 命令 | 功能 | 使用场景 |
|------|------|----------|
| `yarn i18n:check` | 检查 JSON 语法 | 提交前检查、CI 验证 |
| `yarn i18n:fix` | 自动修复常见问题 | 发现格式错误时 |
| `yarn i18n:key-diff` | 检查 key 一致性 | 翻译同步后验证 |
| `yarn i18n:download:safe` | 安全下载翻译 | 从 Crowdin 同步 |
| `yarn i18n:upload` | 上传翻译到 Crowdin | 新增翻译内容时 |

## 🔧 自动化功能

### 1. PR 自动评论

当 CI 检测到翻译文件问题时，会自动在 PR 下方评论：

- **JSON 语法错误**：显示具体错误位置和修复方法
- **Key 一致性问题**：显示缺失或多余的 key

### 2. Crowdin Webhook 自动同步

配置 Crowdin Webhook 后，翻译更新会自动：

1. 下载最新翻译
2. 检查 JSON 语法
3. 自动修复常见问题
4. 检查 key 一致性
5. 创建 Git 提交
6. 如有问题自动创建修复 PR

### 3. Pre-commit Hook

每次提交前自动检查：

- JSON 语法正确性
- 控制字符清理
- 格式规范化

## 📁 文件结构

```
packages/uniswap/src/i18n/locales/translations/
├── en.json          # 英文（基准语言）
├── zh-CN.json       # 简体中文
├── zh-TW.json       # 繁体中文
├── ja-JP.json       # 日语
├── ko-KR.json       # 韩语
└── ...              # 其他语言
```

## 🚨 常见问题

### Q: 提交时提示 JSON 语法错误怎么办？

**A:** 运行自动修复命令：
```bash
yarn i18n:fix
```

### Q: 翻译文件中有乱码字符怎么办？

**A:** 修复脚本会自动清理控制字符，如果仍有问题：
```bash
# 手动检查具体位置
yarn i18n:check
# 查看输出的错误信息，定位到具体行号
```

### Q: 某个语言缺少翻译 key 怎么办？

**A:** 检查 key 一致性：
```bash
yarn i18n:key-diff
# 根据报告添加缺失的 key
```

### Q: Crowdin 同步后出现问题怎么办？

**A:** 使用安全同步命令：
```bash
yarn i18n:download:safe
# 这会自动检查并修复问题
```

## 🔍 调试技巧

### 查看详细错误报告

```bash
# JSON 检查详细输出
yarn i18n:check

# Key 一致性详细报告
yarn i18n:key-diff
# 报告会保存到 i18n-key-report.json
```

### 手动验证修复结果

```bash
# 修复后再次检查
yarn i18n:fix
yarn i18n:check
```

## 📞 获取帮助

1. **查看 CI 日志**：GitHub Actions 会显示详细错误信息
2. **检查 PR 评论**：自动化工具会在 PR 下方提供修复建议
3. **查看报告文件**：`i18n-key-report.json` 包含详细问题分析

## 🎯 最佳实践

1. **开发时**：使用 `t()` 函数包装所有用户可见文本
2. **提交前**：确保翻译文件格式正确
3. **同步后**：使用 `yarn i18n:download:safe` 安全同步
4. **遇到问题**：优先使用自动修复工具，再考虑手动修复

---

**记住：这套体系已经高度自动化，大多数问题都能自动解决！** 🎉 