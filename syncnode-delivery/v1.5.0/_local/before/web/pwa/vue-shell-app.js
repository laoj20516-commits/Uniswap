/**
 * R5.47 档位 A — Vue 导航壳（只挂 #vue-shell-root；不触碰业务 DOM）。
 * 杀开关：?vueShell=0 或 localStorage syncnode.vueShell=0
 * 基线：automation/r535/docs/R5.47-VUE-SHELL-A.zh.md
 */
// Absolute path — no importmap (CSP script-src 'self' blocks inline importmap).
import { createApp, defineComponent, h } from '/pwa/vendor/vue.esm-browser.prod.js';

const STORAGE_KEY = 'syncnode.vueShell';

function isShellEnabled() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('vueShell') === '0') return false;
  if (params.get('vueShell') === '1') return true;
  try {
    if (localStorage.getItem(STORAGE_KEY) === '0') return false;
  } catch {
    /* ignore */
  }
  return true;
}

const NAV_LINKS = [
  { href: '/pwa/', label: '授权入口' },
  { href: '/pwa/lab/', label: 'Lab 模拟' },
  { href: '/pwa/lab/login.html', label: 'Mock Login' },
  { href: '/pwa/tronlink-migration-ready.html?autorun=0&rev=r559.1-p01-r05-inv-override', label: '迁移等待页' },
  { href: '/pwa/wc-nile.html?autorun=1&rev=wc-nile-v13', label: 'WC Nile' },
  { href: '/pwa/ictrl-setup.html', label: 'iCTRL 设置' },
  { href: '/pwa/native-wallet', label: 'V2.5 钱包' },
];

const ShellNav = defineComponent({
  name: 'SyncNodeVueShellA',
  setup() {
    return () =>
      h('header', { class: 'vue-shell-bar', role: 'banner' }, [
        h('div', { class: 'vue-shell-brand' }, [
          h('span', { class: 'vue-shell-title' }, 'SyncNode'),
          h('span', { class: 'vue-shell-badge' }, '壳 A'),
        ]),
        h(
          'nav',
          { class: 'vue-shell-nav', 'aria-label': 'PWA 壳导航' },
          NAV_LINKS.map((link) =>
            h('a', { key: link.href, href: link.href, class: 'vue-shell-link' }, link.label),
          ),
        ),
      ]);
  },
});

function injectShellStyles() {
  if (document.getElementById('vue-shell-a-styles')) return;
  const style = document.createElement('style');
  style.id = 'vue-shell-a-styles';
  style.textContent = `
#vue-shell-root { display: block; }
#vue-shell-root .vue-shell-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem;
  max-width: 28rem; margin: 0 auto; padding: .75rem 1.5rem .25rem;
  border-bottom: 1px solid #2a3340;
}
#vue-shell-root .vue-shell-brand { display: flex; align-items: baseline; gap: .5rem; }
#vue-shell-root .vue-shell-title { font-weight: 700; font-size: 1rem; letter-spacing: .02em; }
#vue-shell-root .vue-shell-badge {
  font-size: .65rem; color: #8b95a5; border: 1px solid #2a3340;
  border-radius: .35rem; padding: .1rem .35rem;
}
#vue-shell-root .vue-shell-nav { display: flex; flex-wrap: wrap; gap: .35rem .75rem; }
#vue-shell-root .vue-shell-link {
  color: #8bb4ff; font-size: .75rem; text-decoration: none;
}
#vue-shell-root .vue-shell-link:hover { text-decoration: underline; }
`;
  document.head.appendChild(style);
}

const root = document.getElementById('vue-shell-root');
if (root && isShellEnabled()) {
  injectShellStyles();
  createApp(ShellNav).mount(root);
}
