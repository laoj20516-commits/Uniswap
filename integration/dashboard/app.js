const byId = id => document.getElementById(id);
const started = performance.now();
let windowStart = started;
let interacted = false;
let errors = 0;
let csp = 0;
let hides = 0;
let timer;
let busy = false;

window.addEventListener('error', () => { errors = Math.min(1000, errors + 1); });
window.addEventListener('unhandledrejection', () => { errors = Math.min(1000, errors + 1); });
document.addEventListener('securitypolicyviolation', () => { csp = Math.min(1000, csp + 1); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hides = Math.min(1000, hides + 1);
});
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => { interacted = true; });
const authorization = () => 'Bearer ' + byId('token').value;

async function refresh() {
  try {
    const response = await fetch('/api/status', {cache: 'no-store', headers:{Authorization: authorization()}});
    if (!response.ok) throw new Error();
    const status = await response.json();
    const backlog = status.queue ? ' · 待处理 ' + ((status.queue.pending || 0) + (status.queue.running || 0)) : '';
    byId('status').textContent = 'iOS 真机 ' + status.ios_real_device + ' · 生产 ' + status.production + backlog;
    byId('events').replaceChildren(...status.events.map(event => {
      const item = document.createElement('li');
      item.textContent = event.source + ' · ' + Object.entries(event.decisions).map(([id, result]) => id + ' ' + result).join(' · ');
      return item;
    }));
  } catch {
    byId('status').textContent = '请检查网关、访问令牌或证据状态';
  }
}
async function sample() {
  if (busy) return;
  busy = true;
  try {
    const marker = crypto.randomUUID();
    const key = 'syncnode-owned-lab-marker-' + marker;
    let exposed;
    let remains;
    try {
      localStorage.setItem(key, marker);
      exposed = localStorage.getItem(key) === marker;
    } finally {
      localStorage.removeItem(key);
      remains = localStorage.getItem(key) === marker;
    }
    const fixture = await fetch('/fixture.js', {cache:'no-store'});
    if (!fixture.ok) throw new Error('fixture unavailable');
    const raw = await fixture.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)),
      byte => byte.toString(16).padStart(2,'0')).join('');
    const sample = {elapsed_seconds: Math.min(86400, (performance.now() - windowStart) / 1000),
      interacted, storage_marker_exposed: exposed, integrity_matches: hash === 'ed114c334aef3050cb4459895d3e1af89e360178daa84ae733c9dab1f561d337',
      errors, csp_violations:csp, page_hides:hides, canary_found: remains};
    const response = await fetch('/api/browser', {method:'POST',
      headers:{'Content-Type':'application/json', Authorization:authorization(),
        'Idempotency-Key': crypto.randomUUID().replaceAll('-','')}, body:JSON.stringify(sample)});
    byId('message').textContent = response.ok ? '观测已提交 · 本页驻留 ' +
      Math.floor((performance.now() - started) / 1000) + ' 秒' : '观测被拒绝';
    if (response.ok) {
      windowStart = performance.now();
      interacted = false;
    }
    await refresh();
  } catch {
    byId('message').textContent = '采集失败，请核对 HTTPS 和访问令牌';
  } finally { busy = false; }
}
byId('sample').addEventListener('click', () => {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
    byId('sample').textContent = '开始本页监控';
    byId('message').textContent = '已停止采集';
    return;
  }
  windowStart = performance.now();
  interacted = false;
  byId('sample').textContent = '停止监控';
  byId('message').textContent = '约 3 秒后提交首份观测';
  setTimeout(() => { if (timer) void sample(); }, 3100);
  timer = setInterval(() => { if (!document.hidden) void sample(); }, 15000);
});
byId('csp-probe').addEventListener('click', () => {
  const probe = document.createElement('script');
  probe.textContent = "document.documentElement.dataset.labProbe = 'unexpected'";
  document.head.append(probe);
  probe.remove();
});
byId('token').addEventListener('change', refresh);
refresh();
setInterval(refresh, 5000);

