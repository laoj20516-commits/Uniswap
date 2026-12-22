export function decodeQrPixels(jsQR, data, width, height) {
  if (typeof jsQR !== 'function' || !width || !height) throw Error('无法识别的配对二维码');
  const code = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
  if (!code?.data) throw Error('无法识别的配对二维码');
  return code.data;
}

export function loadJsQr() {
  if (typeof globalThis.jsQR === 'function') return Promise.resolve(globalThis.jsQR);
  loadJsQr.pending ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/pwa/jsQR.js';
    script.onload = () => (typeof globalThis.jsQR === 'function' ? resolve(globalThis.jsQR) : reject(Error('二维码解码组件没有加载')));
    script.onerror = () => reject(Error('二维码解码组件没有加载'));
    document.head.appendChild(script);
  });
  return loadJsQr.pending;
}

export async function decodeQrImage(blob) {
  const jsQR = await loadJsQr();
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
  bitmap.close?.();
  return decodeQrPixels(jsQR, image.data, image.width, image.height);
}
