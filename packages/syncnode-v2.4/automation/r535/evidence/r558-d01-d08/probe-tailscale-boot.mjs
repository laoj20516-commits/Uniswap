import https from 'node:https';

const origin = process.env.R537_ORIGIN || 'https://syncnode.tail99c1b6.ts.net:8443';
const path = '/pwa/r548-executor-boot.js?rev=r558-p01-discard-only';

const result = await new Promise((resolve) => {
  const req = https.get(
    `${origin}${path}`,
    { rejectUnauthorized: false, timeout: 10000 },
    (res) => {
      let d = '';
      res.on('data', (c) => {
        d += c;
      });
      res.on('end', () => {
        const m = d.match(/REV\s*=\s*'([^']+)'/);
        resolve({
          origin,
          status: res.statusCode,
          bootRev: m ? m[1] : null,
          hasDiscardOnly: d.includes('r558-p01-discard-only'),
          hasP03: d.includes('r558-p03-notpaired'),
        });
      });
    },
  );
  req.on('error', (e) => resolve({ origin, ok: false, error: e.message }));
  req.on('timeout', () => {
    req.destroy();
    resolve({ origin, ok: false, error: 'timeout' });
  });
});

console.log(JSON.stringify(result, null, 2));
