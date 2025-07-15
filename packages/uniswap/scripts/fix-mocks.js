const fs = require('fs');
const path = require('path');

const TEST_DIR = path.resolve(__dirname, '../src/features/transactions/swap/types');
const FILES = ['getSwapFee.test.ts'];

FILES.forEach(file => {
  const filePath = path.join(TEST_DIR, file);
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, 'utf-8');
  // 移除或修正 gasEstimates 字段
  content = content.replace(/gasEstimates:\s*\[.*?\],?/gs, '');
  // 可根据需要补充 shape
  fs.writeFileSync(filePath, content, 'utf-8');
  console.log(`[fix-mocks] 已修正: ${filePath}`);
});

// 输出完成提示
console.log('[fix-mocks] 所有指定文件已处理完成');
