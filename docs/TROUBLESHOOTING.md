# 故障排查 (Troubleshooting)

## Windows: `cpu-features` 构建失败

**错误信息：**

```
Error: Unable to detect compiler type
    at new BuildEnvironment (...node_modules\buildcheck\lib\index.js:133:15)
```

**原因：** `cpu-features` 是 `ssh2`（来自 `@datadog/datadog-ci`）的依赖，包含 C++ 原生代码，需要 C++ 编译器。

**解决方案：**

1. 安装 **Visual Studio Build Tools**（含 C++ 工作负载）：
   - 下载：<https://visualstudio.microsoft.com/visual-cpp-build-tools/>
   - 安装时勾选「使用 C++ 的桌面开发」
   - 或使用 winget：`winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"`

2. 安装完成后，使用 **x64 Native Tools Command Prompt for VS 2022** 打开终端，再执行：

   ```powershell
   yarn install
   ```

## @apollo/client 类型不兼容

若出现 `ApolloClient` 类型在不同 workspace 间不兼容的错误，请确认 `@apollo/client` 仅由根目录声明，各 workspace 不再单独依赖。详见根目录 `package.json` 的 dependencies。
