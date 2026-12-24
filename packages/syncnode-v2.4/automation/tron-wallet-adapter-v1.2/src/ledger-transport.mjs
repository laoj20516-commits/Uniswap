import TransportWebHID from '@ledgerhq/hw-transport-webhid';
import TransportWebBLE from '@ledgerhq/hw-transport-web-ble';

// The engine imports @ledgerhq/hw-transport-webhid directly; engine-deps.mjs points that import here so every
// engine Ledger path (signers, address reads, status checks) can run over USB or Bluetooth.
const MODES = new Set(['hid', 'ble']);
let mode = 'hid';
let bleTransport;

export function transportSupport() {
  const navigator = globalThis.navigator;
  return {hid: Boolean(navigator?.hid), ble: Boolean(navigator?.bluetooth)};
}

export function setLedgerTransportMode(next) {
  if (!MODES.has(next)) throw Error('未知的 Ledger 连接方式');
  mode = next;
}

export const getLedgerTransportMode = () => mode;

export const bleConnection = () => (bleTransport?.notYetDisconnected
  ? {connected: true, name: bleTransport.device?.name || bleTransport.deviceModel?.productName || 'Ledger'}
  : {connected: false});

export function disconnectBle() {
  const transport = bleTransport;
  bleTransport = undefined;
  if (transport?.notYetDisconnected) transport.device.gatt.disconnect();
}

// Bluetooth close() keeps the GATT link, so the engine's per-operation close leaves the session reusable and the
// device chooser only appears for the first connection or after the link drops.
async function openBle() {
  if (bleTransport?.notYetDisconnected) return bleTransport;
  const device = bleTransport?.device;
  try {
    bleTransport = device ? await TransportWebBLE.open(device) : await TransportWebBLE.create();
    return bleTransport;
  } catch (error) {
    bleTransport = undefined;
    throw error;
  }
}

export default class LedgerTransport {
  static create(openTimeout, listenTimeout) {
    return mode === 'ble' ? openBle() : TransportWebHID.create(openTimeout, listenTimeout);
  }
}
