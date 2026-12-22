// POST routes of /local-wallet and who may call them. Everything except passkey login (and first-run registration)
// needs a live session cookie plus the matching x-csrf-token header. There is no per-transfer WebAuthn route: a
// transfer is authorized by POST /local-wallet/transfers inside a live session, and by nothing else.

export const LOCAL_WALLET_PUBLIC_POST = Object.freeze([
  '/local-wallet/control/connect',
  '/auth/login/options',
  '/auth/login/verify',
  /** TronLink key source: password unlock before any session exists. */
  '/local-wallet/unlock',
  '/local-wallet/original-passkey/unlock',
  '/local-wallet/passkey/unlock/options',
  '/local-wallet/passkey/unlock/verify',
]);
/** Allowed without a session only while no user exists (the init token is checked by the handler). */
export const LOCAL_WALLET_INIT_POST = Object.freeze(['/auth/register/options', '/auth/register/verify']);
export const LOCAL_WALLET_SESSION_POST = Object.freeze([
  '/local-wallet/control/pair',
  '/auth/logout',
  '/local-wallet/lock',
  '/local-wallet/passkey/register/options',
  '/local-wallet/passkey/register/verify',
  '/local-wallet/passkey/bind/verify',
  '/local-wallet/passkey/cancel',
  '/local-wallet/estimate',
  '/local-wallet/transfers',
  '/local-wallet/status',
  '/local-wallet/cancel',
  '/local-wallet/new-request-id',
]);
export const LOCAL_WALLET_POST = new Set([...LOCAL_WALLET_PUBLIC_POST, ...LOCAL_WALLET_INIT_POST, ...LOCAL_WALLET_SESSION_POST]);

/** Throws unless `pathname` may run with this session / CSRF header. */
export function authorizeLocalWalletPost({ pathname, session, csrfHeader, requireCsrf }) {
  if (!LOCAL_WALLET_POST.has(pathname)) throw Error('Unknown local-wallet route');
  if (LOCAL_WALLET_PUBLIC_POST.includes(pathname)) return;
  if (LOCAL_WALLET_INIT_POST.includes(pathname) && !session) return;
  if (!session) throw Error('需要登录');
  requireCsrf(session, csrfHeader);
}
