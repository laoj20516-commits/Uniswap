#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🧪 Testing build process...');

// 检查关键文件是否存在
const checks = [
  {
    name: 'Web build files',
    path: path.join(__dirname, 'public/web/index.html'),
    required: true
  },
  {
    name: 'CSP config',
    path: path.join(__dirname, 'public/csp.json'),
    required: true
  },
  {
    name: 'Server build',
    path: path.join(__dirname, 'dist/index.js'),
    required: true
  },
  {
    name: 'ORM config',
    path: path.join(__dirname, 'dist/ormconfig.js'),
    required: true
  }
];

let allPassed = true;

for (const check of checks) {
  const exists = fs.existsSync(check.path);
  const status = exists ? '✅' : '❌';
  console.log(`${status} ${check.name}: ${exists ? 'Found' : 'Missing'}`);

  if (check.required && !exists) {
    allPassed = false;
  }
}

if (allPassed) {
  console.log('\n🎉 All build artifacts are present!');
  console.log('💡 You can now run: yarn start:prod');
} else {
  console.log('\n❌ Some build artifacts are missing!');
  console.log('💡 Please run: yarn build');
  process.exit(1);
}
