/**
 * WalletConnect analogue of pairing-image.js / autoFetchPairingQr.
 * Fetches the computer's current WC QR PNG; caller runs decodeQrImage (jsQR.js).
 */

export function buildWcActiveQrImageUrl(workflowOrigin) {
  let origin;
  try {
    origin = new URL(workflowOrigin).origin;
  } catch {
    return null;
  }
  return `${origin}/api/walletconnect/active-qr.png`;
}

export async function fetchWcPairingImage(workflowOrigin) {
  const url = buildWcActiveQrImageUrl(workflowOrigin);
  if (!url) throw Error('无法获取 WalletConnect 二维码');
  const image = await fetch(url, { cache: 'no-store' });
  if (image.status === 404) throw Error('尚无 WalletConnect 二维码');
  if (!image.ok) throw Error('无法获取 WalletConnect 二维码');
  return image.blob();
}
