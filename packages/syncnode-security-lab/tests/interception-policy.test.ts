import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{it,expect,afterEach}from'vitest';
import{parseInterceptionPolicy,loadInterceptionPolicy}from'../src/interception-policy';
const tempRoot=()=>fs.mkdtempSync(path.join(os.tmpdir(),'interception-lab-'));
const withEnv=(text:string)=>{const root=tempRoot();fs.writeFileSync(path.join(root,'.env'),text);return root;};
afterEach(()=>{delete process.env.DISABLE_INTERCEPTION;});

it('should intercept when the switch or the .env file is missing',()=>{
 expect(parseInterceptionPolicy({})).toEqual({interceptionDisabled:false});
 expect(loadInterceptionPolicy(tempRoot())).toEqual({interceptionDisabled:false});
});
it('should read true as not intercepting and false as intercepting',()=>{
 expect(loadInterceptionPolicy(withEnv('# comment\nDISABLE_INTERCEPTION=true\n'))).toEqual({interceptionDisabled:true});
 expect(loadInterceptionPolicy(withEnv('DISABLE_INTERCEPTION=false\n'))).toEqual({interceptionDisabled:false});
});
it('should reject any value other than true or false',()=>{
 for(const value of['','TRUE','1','yes',' true'])expect(()=>parseInterceptionPolicy({DISABLE_INTERCEPTION:value})).toThrow('DISABLE_INTERCEPTION in .env must be true or false');
 expect(()=>loadInterceptionPolicy(withEnv('DISABLE_INTERCEPTION=on\n'))).toThrow('must be true or false');
});
it('should reject the replaced SIGNATURE_ALLOWED / BROADCAST_ALLOWED switches instead of ignoring them',()=>{
 expect(()=>loadInterceptionPolicy(withEnv('SIGNATURE_ALLOWED=true\nDISABLE_INTERCEPTION=false\n'))).toThrow('SIGNATURE_ALLOWED in .env was replaced by DISABLE_INTERCEPTION');
 expect(()=>parseInterceptionPolicy({BROADCAST_ALLOWED:'false'})).toThrow('BROADCAST_ALLOWED in .env was replaced');
});
it('should ignore the process environment so only .env decides',()=>{
 process.env.DISABLE_INTERCEPTION='true';
 expect(loadInterceptionPolicy(tempRoot())).toEqual({interceptionDisabled:false});
});
