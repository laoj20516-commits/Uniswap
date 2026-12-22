export async function fetchPairingImage() {
  const opened = await fetch('/pwa/pairing-image/session', { method: 'POST', cache: 'no-store' });
  const session = await opened.json();
  if (!opened.ok || typeof session.token !== 'string') throw Error(session.error || '无法建立配对图片会话');
  const image = await fetch('/pwa/pairing-image', { cache: 'no-store', headers: { authorization: 'Bearer ' + session.token } });
  if (!image.ok) {
    const data = await image.json().catch(() => ({}));
    throw Error(data.error || '无法获取配对二维码');
  }
  return image.blob();
}
