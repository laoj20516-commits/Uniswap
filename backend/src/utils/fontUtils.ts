import { registerInterFont } from './fontRegistration.js';

// 注册字体
registerInterFont();

// 获取字体名称，Windows 系统使用系统字体
export const getFontFamily = (size: string, weight: string = '') => {
  const isWindows = process.platform === 'win32';
  const fontName = isWindows ? 'Arial' : 'Inter';
  return `${weight} ${size} ${fontName}, sans-serif`.trim();
};

// 预定义的字体样式
export const fonts = {
  heading: (size: string) => getFontFamily(size, 'bold'),
  body: (size: string) => getFontFamily(size),
  caption: (size: string) => getFontFamily(size),
}; 