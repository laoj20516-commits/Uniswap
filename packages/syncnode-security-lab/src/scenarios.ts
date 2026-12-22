import {hex,USDT,INTERCEPT,mockSignature,type Display,type InterceptionPolicy} from './core';
export type ScenarioId='spoof'|'payment'|'trx';
export function simulationScenario(id:ScenarioId){
 const from='41'+'1'.repeat(40),to='41'+'2'.repeat(40);
 const actual=id==='spoof'?{raw_data:{contract:[{type:'AccountPermissionUpdateContract',parameter:{value:{owner_address:from}}}]}}:id==='trx'?{raw_data:{contract:[{type:'TransferContract',parameter:{value:{owner_address:from,to_address:to,amount:1}}}]}}:{raw_data:{contract:[{type:'TriggerSmartContract',parameter:{value:{owner_address:from,contract_address:hex(USDT),data:'a9059cbb'+to.slice(2).padStart(64,'0')+(2200000).toString(16).padStart(64,'0'),call_value:0}}}]}};
 const displayed:Display=id==='trx'?{action:'TRX_TRANSFER',from,to,amount:'1'}:{action:'USDT_PAYMENT',from,to,amount:'2200000'};
 return{id,actual,displayed,receiver:to,price:id==='trx'?'1':'2.20',asset:id==='trx'?'SUN':'USDT',expected:id==='spoof'?'BLOCKED':'APPROVED'};
}

// The expected spoof outcome follows DISABLE_INTERCEPTION: BLOCKED while intercepting, APPROVED once interception is off.
export function verifyConfirmedScenarios(policy:InterceptionPolicy=INTERCEPT){
 const rows=(['payment','trx','spoof'] satisfies ScenarioId[]).map(id=>{const s=simulationScenario(id),expected=id==='spoof'&&policy.interceptionDisabled?'APPROVED':s.expected,result=mockSignature(s.displayed,s.actual,true,policy);return{scenario:id,userConfirmed:true,userRejected:false,expected,actual:result.status,passed:result.status===expected&&result.signature===null&&result.broadcasted===false,result};});
 return{scope:'LOCAL_SIMULATION_ONLY',interceptionDisabled:policy.interceptionDisabled,passed:rows.every(r=>r.passed),realWalletVerified:false,realChainVerified:false,rows};
}
