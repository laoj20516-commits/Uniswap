// 自动检测并尝试删除被占用的 executionHistory.bin 文件，辅助 Windows 下 yarn install
const fs = require('fs');
const path = require('path');

const targetFile = path.resolve(__dirname, '../node_modules/@react-native/gradle-plugin/.gradle/8.10.2/executionHistory/executionHistory.bin');

try {
  fs.accessSync(targetFile, fs.constants.W_OK);
  // 尝试删除
  fs.unlinkSync(targetFile);
  console.log('[check-busy-files] executionHistory.bin 已自动删除');
} catch (err) {
  if (err.code === 'EBUSY' || err.code === 'EPERM') {
    console.error(`[check-busy-files] 文件被占用：${targetFile}\n请关闭所有相关进程（如 VSCode、终端、Java/Gradle），或重启电脑后重试。`);
    process.exit(1);
  } else if (err.code === 'ENOENT') {
    // 文件不存在，无需处理
  } else {
    console.error(`[check-busy-files] 其他错误: ${err.message}`);
    process.exit(1);
  }
}
