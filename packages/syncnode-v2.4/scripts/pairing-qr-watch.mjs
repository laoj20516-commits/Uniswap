import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pairingSlotActive} from './pairing-qr.mjs';

const [jsonPath, statusPath, statePath] = process.argv.slice(2);
function publish(valid) {
  fs.writeFileSync(statusPath, `${JSON.stringify({valid})}\n`);
  if (!valid) process.exit(0);
}
function check() {
  try {
    const payload = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const db = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    const codeHash = createHash('sha256').update(String(payload.code)).digest('hex');
    publish(pairingSlotActive(db.pairings?.[codeHash], Date.now()));
  } catch {
    publish(false);
  }
}
check();
setInterval(check, 2000);
