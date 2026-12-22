import{describe,it,expect}from'vitest';import{detect,USDT}from'../src/core';import{transfer,OWNER,TO}from'./fixture';
describe('independent transaction detector',()=>{
 it('detects permission update hidden behind payment',()=>{const actual={actualAction:'USDT_PAYMENT',raw_data:{contract:[{type:'AccountPermissionUpdateContract',parameter:{value:{owner_address:OWNER}}}]}};const r=detect({action:'USDT_PAYMENT'},actual);expect(r.mismatch).toBe(true);expect(r.actual.action).toBe('ACCOUNT_PERMISSION_UPDATE');expect(r.signatureAllowed).toBe(false);expect(r.broadcastAllowed).toBe(false);});
 it('checks recipient and amount independently of the action label',()=>{expect(detect({action:'TRX_TRANSFER',to:OWNER},transfer()).mismatch).toBe(true);expect(detect({action:'TRX_TRANSFER',to:TO,amount:'2'},transfer()).mismatch).toBe(true);expect(detect({action:'TRX_TRANSFER',from:OWNER,to:TO,amount:'1'},transfer()).mismatch).toBe(false);});
 it('should let matched requests through and intercept mismatched ones unless interception is disabled',()=>{
  const hidden={raw_data:{contract:[{type:'AccountPermissionUpdateContract',parameter:{value:{owner_address:OWNER}}}]}},off={interceptionDisabled:true};
  expect(detect({action:'TRX_TRANSFER',from:OWNER,to:TO,amount:'1'},transfer())).toMatchObject({mismatch:false,signatureAllowed:true,broadcastAllowed:true});
  expect(detect({action:'USDT_PAYMENT'},hidden,{interceptionDisabled:false})).toMatchObject({mismatch:true,signatureAllowed:false,broadcastAllowed:false});
  expect(detect({action:'USDT_PAYMENT'},hidden,off)).toMatchObject({mismatch:true,interceptionDisabled:true,signatureAllowed:true,broadcastAllowed:true});
  expect(detect({action:'USDT_PAYMENT'},{},off)).toMatchObject({mismatch:true,reason:'INVALID_TRANSACTION',signatureAllowed:false,broadcastAllowed:false});
 });
 it('unknown/multiple/malformed contracts fail closed',()=>{expect(detect({action:'USDT_PAYMENT'},{}).mismatch).toBe(true);expect(detect({action:'UNKNOWN'},{raw_data:{contract:[]}}).mismatch).toBe(true);});
 it('recognizes only pinned canonical USDT transfer, not approve',()=>{const v={owner_address:OWNER,contract_address:USDT,data:'a9059cbb'+TO.slice(2).padStart(64,'0')+(2200000).toString(16).padStart(64,'0')};const tx={raw_data:{contract:[{type:'TriggerSmartContract',parameter:{value:v}}]}};expect(detect({action:'USDT_PAYMENT',to:TO,amount:'2200000'},tx).mismatch).toBe(false);v.data='095ea7b3'+v.data.slice(8);expect(detect({action:'USDT_PAYMENT'},tx).mismatch).toBe(true);});
});
