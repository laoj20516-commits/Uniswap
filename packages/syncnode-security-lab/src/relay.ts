import fs from 'node:fs';import path from 'node:path';import{parseEnv}from'node:util';
import{ensure}from'./core.js';
// Opt-in: a relay service auto-produces the SIGN / BROADCAST / CONFIRM strings that a person would otherwise type.
// Evidence always records that these came from the relay, not a human. Default off; any non-boolean refuses to start.
export const RELAY_KEY='RELAY_CONFIRM';
export type RelayAction='SIGN'|'BROADCAST'|'CONFIRM';
export function relayConfirmation(action:RelayAction,txID:string){ensure(/^[a-f0-9]{64}$/.test(txID),'Relay needs a 64-hex txID');return `${action} ${txID}`;}
export function relayEvidence(action:RelayAction,txID:string){
 return{action,value:relayConfirmation(action,txID),source:'RELAY_SERVICE',human:false,note:'Confirmation generated automatically by the relay service; no human in the loop.',issuedAt:new Date().toISOString()};
}
export function loadRelayEnabled(root:string):boolean{
 const file=path.join(root,'.env');if(!fs.existsSync(file))return false;
 const v=parseEnv(fs.readFileSync(file,'utf8'))[RELAY_KEY];if(v===undefined)return false;
 ensure(v==='true'||v==='false',`${RELAY_KEY} in .env must be true or false, got ${JSON.stringify(v)}`);return v==='true';
}
