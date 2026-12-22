import {test} from 'node:test';import assert from 'node:assert/strict';
import {validSession} from '../dist/m01-connection/index.js';import {isActive} from '../dist/m03-permission/index.js';import {validAmount} from '../dist/m05-transaction/index.js';import {validChallenge} from '../dist/m07-security/index.js';import {hash,verifyRows} from '../dist/m10-audit/index.js';
for(const [a,b,w] of [['','',false],['x','x',true],['x',null,false],['x','X',false],['x',1,false]])test('session boundary '+JSON.stringify([a,b]),()=>assert.equal(validSession(a,b),w));
for(const [a,u,n,w] of [[true,10,9,true],[true,10,10,false],[true,10,11,false],[false,10,9,false]])test('permission boundary '+JSON.stringify([a,u,n]),()=>assert.equal(isActive(a,u,n),w));
for(const [a,b,w] of [[1,1,true],[1,0,false],[2,1,false],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,true],[Number.MAX_SAFE_INTEGER+1,Infinity,false]])test('amount boundary '+a+'/'+b,()=>assert.equal(validAmount(a,b),w));
for(const [a,b,u,n,w] of [['x','x',10,9,true],['x','x',10,10,false],['','',10,9,false],['x','y',10,9,false]])test('challenge boundary '+JSON.stringify([a,b,u,n]),()=>assert.equal(validChallenge(a,b,u,n),w));
test('audit rejects malformed JSON',()=>assert.equal(verifyRows([{seq:1,body:'{',digest:hash('{')}]),false));
test('audit rejects wrong genesis',()=>{const body=JSON.stringify({previous:'wrong'});assert.equal(verifyRows([{seq:1,body,digest:hash(body)}]),false);});
