/**
 * P2 stubs: surfaces exist for future DeviceApproval wiring; Node service must not open WebHID here.
 */
import {assertEvmProductGate, assertLedgerProductGate} from './product-gates.mjs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {loadTronlinkCore} = require('./load-core.cjs');

export function createLedgerTrxSignerStub(env = process.env) {
  assertLedgerProductGate(env);
  const {LedgerTrxSigner} = loadTronlinkCore();
  return new LedgerTrxSigner();
}

export function createEvmWalletStub(env = process.env) {
  assertEvmProductGate(env);
  const {EvmWallet} = loadTronlinkCore();
  return new EvmWallet();
}
