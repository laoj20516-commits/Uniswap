import { ensureInterRegisteredForCanvas } from './fontRegistration.js'

let prepared = false
function prepareCanvasFonts(): void {
  if (prepared) {return}
  prepared = true
  ensureInterRegisteredForCanvas()
}

/** 供 node-canvas 绘制（api/image 等）；首次调用时尝试注册 Inter TTF */
export const getFontFamily = (size: string, weight: string = '') => {
  prepareCanvasFonts()
  const isWindows = process.platform === 'win32'
  const fontName = isWindows ? 'Arial' : 'Inter'
  return `${weight} ${size} ${fontName}, sans-serif`.trim()
}

export const fonts = {
  heading: (size: string) => getFontFamily(size, 'bold'),
  body: (size: string) => getFontFamily(size),
  caption: (size: string) => getFontFamily(size),
}
