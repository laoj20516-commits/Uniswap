import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{it,expect}from'vitest';
import{relayConfirmation,relayEvidence,loadRelayEnabled}from'../src/relay';import{confirmationMatches}from'../src/nile-acceptance';
const tempRoot=()=>fs.mkdtempSync(path.join(os.tmpdir(),'relay-lab-'));
const withEnv=(text:string)=>{const root=tempRoot();fs.writeFileSync(path.join(root,'.env'),text);return root;};
const id='ab'.repeat(32);

it('should produce the exact confirmation strings a person would type',()=>{
 expect(relayConfirmation('SIGN',id)).toBe(`SIGN ${id}`);expect(relayConfirmation('BROADCAST',id)).toBe(`BROADCAST ${id}`);
 expect(confirmationMatches(relayConfirmation('CONFIRM',id),id)).toBe(true);
});
it('should refuse a malformed txID instead of producing a confirmation',()=>{
 for(const bad of['', 'AB'.repeat(32),'ab'.repeat(31),'zz'.repeat(32)])expect(()=>relayConfirmation('SIGN',bad)).toThrow('64-hex txID');
});
it('should mark relay evidence as machine-generated with no human',()=>{
 expect(relayEvidence('BROADCAST',id)).toMatchObject({value:`BROADCAST ${id}`,source:'RELAY_SERVICE',human:false});
});
it('should default relay off and accept only true or false from .env',()=>{
 expect(loadRelayEnabled(tempRoot())).toBe(false);
 expect(loadRelayEnabled(withEnv('RELAY_CONFIRM=true\n'))).toBe(true);expect(loadRelayEnabled(withEnv('RELAY_CONFIRM=false\n'))).toBe(false);
 expect(()=>loadRelayEnabled(withEnv('RELAY_CONFIRM=yes\n'))).toThrow('RELAY_CONFIRM in .env must be true or false');
});
