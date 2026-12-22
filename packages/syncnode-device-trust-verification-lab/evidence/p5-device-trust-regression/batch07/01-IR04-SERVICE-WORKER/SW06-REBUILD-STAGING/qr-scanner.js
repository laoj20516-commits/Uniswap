import { loadJsQr } from './qr-decoder.js';

export async function scanQr(video, onText) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('这个浏览器不能打开摄像头');
  const jsQR = await loadJsQr();
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let frame = 0;
  let stopped = false;
  let last = 0;
  function stop() {
    stopped = true;
    cancelAnimationFrame(frame);
    for (const track of stream.getTracks()) track.stop();
  }
  try {
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    stop();
    throw error;
  }
  const scan = time => {
    if (stopped) return;
    frame = requestAnimationFrame(scan);
    if (time - last < 200 || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight || !context) return;
    last = time;
    const scale = Math.min(1, 480 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    const code = jsQR(image.data, width, height, { inversionAttempts: 'dontInvert' });
    if (code?.data && onText(code.data) === true) stop();
  };
  frame = requestAnimationFrame(scan);
  return stop;
}
