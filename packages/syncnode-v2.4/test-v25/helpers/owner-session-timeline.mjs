import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

export async function observeOwnerSession(page, expectConnected) {
  const origin = new URL(page.url()).origin;
  const paths = new Set(['/api/session/challenge', '/api/session']);
  const start = performance.now();
  const host = [];
  const loop = monitorEventLoopDelay({ resolution: 20 });
  const mark = (event, details = {}) => host.push({ event, ms: Math.round(performance.now() - start), ...details });
  function record(request, event, status) {
    const url = new URL(request.url());
    if (request.method() === 'POST' && url.origin === origin && paths.has(url.pathname)) {
      mark(event, { route: url.pathname, status });
    }
  }
  const onRequest = request => record(request, 'request');
  const onResponse = response => record(response.request(), 'response', response.status());
  const onFinished = request => record(request, 'response-finished');
  page.on('request', onRequest);
  page.on('response', onResponse);
  page.on('requestfinished', onFinished);
  loop.enable();
  try {
    await page.evaluate(() => {
      const start = performance.now();
      const events = [];
      const wallet = document.getElementById('wallet');
      const button = document.getElementById('connect');
      const mark = event => events.push({ event, ms: Math.round(performance.now() - start) });
      const onClick = () => mark('click');
      button.addEventListener('click', onClick, { capture: true, once: true });
      const observer = new MutationObserver(() => {
        mark(wallet.textContent.includes('已验证会话') ? 'owner-verified-in-dom' : 'wallet-status-changed');
      });
      observer.observe(wallet, { childList: true, characterData: true, subtree: true });
      window.__ownerSessionTestTimeline = () => {
        observer.disconnect();
        button.removeEventListener('click', onClick, true);
        delete window.__ownerSessionTestTimeline;
        const rect = wallet.getBoundingClientRect();
        const style = getComputedStyle(wallet);
        return {
          events,
          walletMatches: document.querySelectorAll('#wallet').length,
          walletVisible: rect.width > 0 && rect.height > 0 && style.visibility === 'visible',
          ownerVerified: wallet.textContent.includes('已验证会话'),
        };
      };
    });
    mark('click-start');
    await page.locator('#connect').click();
    mark('assertion-start');
    await expectConnected();
    mark('assertion-passed');
  } catch (error) {
    mark('assertion-or-click-failed');
    throw error;
  } finally {
    loop.disable();
    page.off('request', onRequest);
    page.off('response', onResponse);
    page.off('requestfinished', onFinished);
    const browser = await page.evaluate(() => window.__ownerSessionTestTimeline?.()).catch(() => null);
    console.log('Owner session timing', JSON.stringify({
      host, browser,
      loopSamples: loop.count,
      loopP99Ms: Math.round(loop.percentile(99) / 1e6),
      loopMaxMs: Math.round(loop.max / 1e6),
    }));
  }
}
