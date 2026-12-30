/**
 * M12. In-memory TIP-6963 stand-in for the independent lab.
 * It announces a provider. It does not hold keys and it does not sign.
 */

export function createMockProvider({
  uuid = '11111111-1111-4111-8111-111111111111',
  name = 'SyncNode Mock Wallet',
  rdns = 'lab.syncnode.mock',
  behavior = 'announce',
} = {}) {
  const provider = Object.freeze({
    request() {
      if (behavior === 'reject') {
        const error = new Error('USER_REJECTED');
        error.code = 4001;
        return Promise.reject(error);
      }
      if (behavior === 'timeout') return new Promise(() => {});
      return Promise.resolve({ lab: true, accounts: [] });
    },
  });
  return Object.freeze({
    info: Object.freeze({ uuid, name, icon: null, rdns }),
    provider,
    behavior,
    labOnly: true,
  });
}

export function announceMockProvider(win, mock) {
  if (!win || typeof win.addEventListener !== 'function') throw new Error('WINDOW_REQUIRED');
  const detail = Object.freeze({ info: mock.info, provider: mock.provider });
  const announce = () => win.dispatchEvent(new win.CustomEvent('TIP6963:announceProvider', { detail }));
  win.addEventListener('TIP6963:requestProvider', announce);
  announce();
  return () => win.removeEventListener('TIP6963:requestProvider', announce);
}
