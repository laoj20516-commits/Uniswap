// scripts/clean-packages.mjs
import fs from 'fs';
import path from 'path';

const packagesDir = path.resolve('packages');

console.log('🧹 清理 packages/* 中的 .gitignore，占位为 .gitkeep...\n');

const dirs = fs.readdirSync(packagesDir);

dirs.forEach((dir) => {
  const fullPath = path.join(packagesDir, dir);
  const stat = fs.statSync(fullPath);

  if (!stat.isDirectory()) return;

  const files = fs.readdirSync(fullPath);
  const gitignorePath = path.join(fullPath, '.gitignore');
  const gitkeepPath = path.join(fullPath, '.gitkeep');

  if (files.length === 0) {
    // 空目录 → 创建 .gitkeep
    fs.writeFileSync(gitkeepPath, '');
    console.log(`📁 空目录: ${dir} → 添加 .gitkeep`);
    return;
  }

  if (
    files.length === 1 &&
    files.includes('.gitignore') &&
    fs.existsSync(gitignorePath)
  ) {
    const content = fs.readFileSync(gitignorePath, 'utf-8').trim();
    if (content === '*' || content === '') {
      fs.unlinkSync(gitignorePath);
      fs.writeFileSync(gitkeepPath, '');
      console.log(`🗑️ 删除 .gitignore 并添加 .gitkeep → ${dir}`);
    }
  }
});

console.log('\n✅ 清理完成。');
