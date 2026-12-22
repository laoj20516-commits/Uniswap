import fs from 'node:fs';import path from 'node:path';import{parseEnv}from'node:util';
import{ensure,INTERCEPT,type InterceptionPolicy}from'./core.js';
export const INTERCEPTION_KEY='DISABLE_INTERCEPTION';
const REPLACED_KEYS=['SIGNATURE_ALLOWED','BROADCAST_ALLOWED'];
export function parseInterceptionPolicy(vars:Record<string,string|undefined>):InterceptionPolicy{
 for(const key of REPLACED_KEYS)ensure(vars[key]===undefined,`${key} in .env was replaced by ${INTERCEPTION_KEY}; remove it`);
 const v=vars[INTERCEPTION_KEY];if(v===undefined)return INTERCEPT;
 ensure(v==='true'||v==='false',`${INTERCEPTION_KEY} in .env must be true or false, got ${JSON.stringify(v)}`);
 return{interceptionDisabled:v==='true'};
}
// Only <root>/.env is read, so a leftover shell variable cannot switch interception off.
export function loadInterceptionPolicy(root:string):InterceptionPolicy{
 const file=path.join(root,'.env');
 return parseInterceptionPolicy(fs.existsSync(file)?parseEnv(fs.readFileSync(file,'utf8')):{});
}
