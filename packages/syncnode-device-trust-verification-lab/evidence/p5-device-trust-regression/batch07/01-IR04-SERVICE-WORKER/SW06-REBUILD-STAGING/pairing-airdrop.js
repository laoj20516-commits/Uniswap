export function choosePairingImage(input) {
  input.value = '';
  return new Promise((resolve, reject) => {
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) reject(Error('没有选择二维码图片'));
      else resolve(file);
    }, { once: true });
    input.click();
  });
}
