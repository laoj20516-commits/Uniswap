import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { address, check } from './policy.mjs';
import { verifyCapabilitySignature } from './wallet-signature-check.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Local evidence only. This module has no wallet, HTTP or broadcast dependency.
export class SignatureStore {
  constructor(directory, { account, now = Date.now } = {}) {
    this.directory = path.resolve(directory); this.account = address(account); this.now = now;
    fs.mkdirSync(this.directory, { recursive:true, mode:0o700 });
  }
  verifyAndSave(body) {
    check(body && typeof body === 'object', 'Invalid signature request');
    const fields = body.kind === 'message' ? ['kind','message','signature'] : body.kind === 'typed-data' ? ['kind','domain','types','value','signature','account'] : ['kind','tx'];
    check(Object.keys(body).every(key => fields.includes(key)), 'Unexpected signature request field');
    if (body.account !== undefined) check(address(body.account) === this.account, 'Expected account differs from server account');
    const payload = JSON.parse(JSON.stringify(body));
    const result = verifyCapabilitySignature(body.kind === 'typed-data' ? {...payload, account:this.account} : payload);
    const recovered = result.signers ?? [result.recovered];
    const matches = recovered.length === 1 && recovered[0] === this.account;
    const record = { version:1, network:'nile', expectedAccount:this.account, payload, result:{...result, matches}, broadcastEnabled:false };
    const id = digest(record), file = path.join(this.directory, `${id}.json`);
    const evidence = {...record, id, savedAt:this.now()};
    try {
      const fd = fs.openSync(file, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify(evidence, null, 2)+'\n'); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const saved = JSON.parse(fs.readFileSync(file,'utf8'));
      const {id:storedId, savedAt, ...storedRecord} = saved;
      check(storedId === id && digest(storedRecord) === id, 'Signature evidence integrity failure');
    }
    return {...result, matches, expectedAccount:this.account, evidenceId:id, saved:true, broadcastEnabled:false};
  }
}
