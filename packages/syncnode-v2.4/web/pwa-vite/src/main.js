/**
 * Vite entry: shell only, then load legacy onboarding as external module (not bundled).
 * BUSINESS_REWRITE=false
 */
import { mountVueShell } from './vue-shell.js';

mountVueShell();

const ONBOARDING = `${import.meta.env.BASE_URL}onboarding-app.js?rev=r550-phone-oneclick-v6`;

if (!document.querySelector('script[data-syncnode-onboarding]')) {
  const s = document.createElement('script');
  s.type = 'module';
  s.dataset.syncnodeOnboarding = '1';
  s.src = ONBOARDING;
  document.body.appendChild(s);
}
