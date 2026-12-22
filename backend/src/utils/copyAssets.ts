import fs from 'fs';
import path from 'path';

export function copyAssetsIfMissing() {
  const srcDir = path.join(process.cwd(), 'src/assets');
  const distDir = path.join(process.cwd(), 'dist/assets');

  // 只在开发环境下自动复制
  if (process.env.NODE_ENV !== 'development') {return;}

  // 检查 dist/assets/fonts/Inter-Regular.ttf 是否存在
  const fontDist = path.join(distDir, 'fonts', 'Inter-Regular.ttf');

  if (!fs.existsSync(fontDist)) {
    if (!fs.existsSync(srcDir)) {
      // 无源目录时不复制（非所有环境都提交 src/assets；字体可另用 download-inter-font 等脚本）
      return
    }
    // 递归复制 src/assets 到 dist/assets
    const copyDir = (src: string, dest: string) => {
      if (!fs.existsSync(dest)) {fs.mkdirSync(dest, { recursive: true });}
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        if (entry.isDirectory()) {
          copyDir(srcPath, destPath);
        } else {
          fs.copyFileSync(srcPath, destPath);
        }
      }
    };
    copyDir(srcDir, distDir);
    // 只输出一次提示
    // eslint-disable-next-line no-console
    console.log('[dev] 已自动复制 src/assets 到 dist/assets');
  }
}
