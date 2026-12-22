/**
 * Mode A Vue shell only — mount #vue-shell-root; never touch #legacy-main business DOM.
 * @see automation/r535/docs/R5.47-ARCHITECTURE-MODE-A-FREEZE.zh.md
 */
import { createApp, defineComponent, h } from 'vue';

const STORAGE_KEY = 'syncnode.vueShell';

export function isShellEnabled() {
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
  { href: '/pwa/tronlink-migration-ready.html?autorun=0&rev=r558-p01-diag-display', label: '迁移等待页' },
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
          h('span', { class: 'vue-shell-badge' }, '壳 A · Vite'),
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

export function mountVueShell() {
  const root = document.getElementById('vue-shell-root');
  if (!root || !isShellEnabled()) return false;
  injectShellStyles();
  createApp(ShellNav).mount(root);
  return true;
}
