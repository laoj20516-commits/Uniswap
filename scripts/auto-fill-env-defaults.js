const fs = require('fs');
const path = require('path');

const envFiles = [
  '.env',
  '.env.local',
  '.env.defaults',
  'apps/web/.env',
  'apps/extension/.env',
  'backend/.env',
  // 可根据需要添加更多路径
];

const allVars = new Set();
const envDefaultsPath = path.resolve(__dirname, '../.env.defaults');

// 1. 收集所有变量名
envFiles.forEach(file => {
  const filePath = path.resolve(__dirname, '../', file);
  if (fs.existsSync(filePath)) {
    const lines = fs.readFileSync(filePath, 'utf-8').split('\n');
    lines.forEach(line => {
      const match = line.match(/^([A-Z0-9_]+)=/);
      if (match) allVars.add(match[1]);
    });
  }
});

// 2. 读取 .env.defaults
let defaultsContent = '';
let defaultsVars = new Set();
if (fs.existsSync(envDefaultsPath)) {
  defaultsContent = fs.readFileSync(envDefaultsPath, 'utf-8');
  defaultsContent.split('\n').forEach(line => {
    const match = line.match(/^([A-Z0-9_]+)=/);
    if (match) defaultsVars.add(match[1]);
  });
}

// 3. 找出缺失变量并补齐
const missingVars = [...allVars].filter(v => !defaultsVars.has(v));
if (missingVars.length > 0) {
  let toAppend = '\n# 自动补齐缺失变量\n';
  missingVars.forEach(v => {
    toAppend += `${v}=\n`;
  });
  fs.appendFileSync(envDefaultsPath, toAppend);
  console.log(`已自动补齐 .env.defaults 缺失变量: ${missingVars.join(', ')}`);
} else {
  console.log('.env.defaults 已包含所有变量，无需补齐。');
}
