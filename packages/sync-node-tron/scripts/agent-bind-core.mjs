// Reviewed one-off bootstrap binding only. No arbitrary contract calls or message signing.
import {appendsOneSignature}from './gov-core.mjs';
import {txSigners}from './native-permission-core.mjs';
export const AGENT_BIND=Object.freeze({
 chainId:3448148188,
 owner:'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',ownerHex41:'411cd0003aa1d04336de69f4adbb6d25e043211dda',
 registry:'TEk9HK1ReJvrNFwgW99HpfQzdqwFSdgJH6',registryHex41:'4134601dc55e9350a42e848178c2902a67f59b493a',
 controller:'TUXUArRLY23dU73W2MGoDDjzDwceAcTTzK',controllerHex41:'41cb8c3cb9eb50b13f81006b4d9278a2688f260fa3',
 factoryHex41:'414f50217c14999d457e355503b3f23dfbd8560cd7',
 registryRuntimeHash:'0x35c12e01eb119bfaa5eaa9b5997c62679400a27f82dbec0cf9c19b4936cc0d1d',
 factoryRuntimeHash:'0xdc3765b31b8e95630b4d3e5a2e505d234eb31bc5b5ae53191e5ccd4b17ea5f7f',
 signerId:'0x9ca62f9187057f731c63137cdc5ac9e62ba92d5e4702aa9ced49fdfe48b8c7c9',
 calldata:'0x92eefe9b000000000000000000000000cb8c3cb9eb50b13f81006b4d9278a2688f260fa3',
 calldataHash:'0x79809b0f74e6c712ce63c24bd93c27ade678ad263a86cd01cde0fda19153dd80',
 feeLimitSun:50000000,
});
export function inspectAgentBind(ethers,tx,{now=Date.now(),signed=false,txCheck,scope=AGENT_BIND}={}){
 if(!tx||JSON.stringify(tx).length>20000)throw Error('绑定交易格式无效');
 if(typeof txCheck!=='function'||!txCheck(tx))throw Error('交易JSON、protobuf或txID不一致');
 const cs=tx.raw_data?.contract??[],c=cs[0],v=c?.parameter?.value;
 if(cs.length!==1||c.type!=='TriggerSmartContract'||!v)throw Error('只允许一笔绑定合约调用');
 if(v.owner_address!==scope.ownerHex41||v.contract_address!==scope.registryHex41)throw Error('绑定A或Registry不符');
 if((c.Permission_id??0)!==0||tx.raw_data.data!==undefined||v.call_token_value!==undefined||v.token_id!==undefined||(v.call_value??0)!==0)throw Error('绑定不得附带TRX、TRC10、memo或其他权限');
 if('0x'+v.data!==scope.calldata||ethers.keccak256('0x'+v.data)!==scope.calldataHash)throw Error('绑定调用数据不符');
 if(tx.raw_data.fee_limit!==scope.feeLimitSun)throw Error('绑定硬性费用上限必须为50 TRX');
 const {timestamp,expiration}=tx.raw_data;
 if(!Number.isSafeInteger(timestamp)||!Number.isSafeInteger(expiration)||timestamp>now+30000||timestamp<now-180000||expiration<=now+10000||expiration>now+181000)throw Error('绑定交易已过期或有效期不符合策略');
 if(signed){if(tx.signature?.length!==1||txSigners(ethers,tx)[0]!==scope.ownerHex41)throw Error('绑定签名必须来自原账户A');}
 else if(tx.signature!==undefined)throw Error('准备的绑定交易必须未签名');
 return {...scope,action:'SET_CONTROLLER',callValue:0,grant:false,autoExecution:false,broadcast:false,txID:tx.txID,expiresAt:expiration};
}
export function inspectSignedAgentBind(ethers,unsigned,signed,options){
 if(!appendsOneSignature(unsigned,signed))throw Error('签名后绑定交易内容发生变化');
 return inspectAgentBind(ethers,signed,{...options,signed:true});
}
