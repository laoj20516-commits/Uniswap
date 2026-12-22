import { acceptPairingScan } from './pairing.js';

export const PAIRING_MODES = Object.freeze(['image', 'airdrop', 'camera']);

export function createPairingImport() {
  let state = { status: 'idle', mode: null, pairing: null, error: null };
  return {
    get state() { return { ...state, pairing: state.pairing ? { ...state.pairing } : null }; },
    begin(mode) {
      if (!PAIRING_MODES.includes(mode)) throw Error('unknown pairing mode');
      state = { status: 'acquiring', mode, pairing: null, error: null };
    },
    accept(text, pageOrigin) {
      const accepted = acceptPairingScan(text, pageOrigin);
      if (!accepted.stop) return accepted;
      state = accepted.pairing
        ? { status: 'ready', mode: state.mode, pairing: accepted.pairing, error: null }
        : { status: 'rejected', mode: state.mode, pairing: null, error: accepted.error.message };
      return accepted;
    },
    reject(message) {
      state = { status: 'rejected', mode: state.mode, pairing: null, error: message || '无法获取配对二维码' };
    },
  };
}
