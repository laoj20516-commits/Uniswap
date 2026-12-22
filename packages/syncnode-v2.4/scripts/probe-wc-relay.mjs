import WebSocket from 'ws';

const urls = [
  'wss://relay.walletconnect.org',
  'wss://relay.walletconnect.com',
];

for (const url of urls) {
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      console.log(JSON.stringify({ url, ok: false, error: 'timeout_8s' }));
      try { socket.terminate(); } catch { /* ignore */ }
      resolve();
    }, 8000);
    const socket = new WebSocket(url);
    socket.on('open', () => {
      clearTimeout(timer);
      console.log(JSON.stringify({ url, ok: true }));
      socket.close();
      resolve();
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      console.log(JSON.stringify({ url, ok: false, error: String(err.message || err) }));
      resolve();
    });
  });
}
