// @ts-check
import {createMockLabService} from './mock-lab-service.mjs';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function createExperiment() {
  const wallet = createMockLabService();
  const auth = 'Bearer ' + wallet.login({accountId:'LAB-001'}).token;
  wallet.connect(auth);
  wallet.bindDevice(auth, {deviceId:'LAB-DEVICE-001'});
  const used = new Set();
  /** @param {string} decision @param {string} requestId */
  return (decision, requestId) => {
    if (!['approve','reject','timeout'].includes(decision) || !/^LAB-REQ-\d+$/.test(requestId)) {
      throw Error('LAB_INPUT_INVALID');
    }
    if (used.has(requestId)) throw Error('LAB_REPLAY');
    used.add(requestId);
    const {status} = wallet.approval(auth, {decision, requestId});
    const allowed = status === 'APPROVED_LAB';
    const permission = wallet.setPermission(auth, {state:allowed ? 'ACTIVE3' : 'NONE'}).to;
    const tx = allowed ? wallet.simulate(auth, {amount:'1'}) : null;
    return {decision, status, permission, ledger:tx && {
      before:tx.before, after:tx.after, broadcast:tx.broadcast, kind:tx.ledger,
    }};
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = createExperiment();
  const results = ['approve','reject','timeout'].map((decision,i) => run(decision,'LAB-REQ-'+i));
  writeFileSync('LAB-REPORT.json', JSON.stringify({scope:'LAB_ONLY',results}, null, 2));
}
