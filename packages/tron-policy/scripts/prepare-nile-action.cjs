// Builds unsigned Nile contract calls; no private keys or broadcast.
const fs=require('node:fs'),path=require('node:path');
const {TronWeb}=require('tronweb');const {Interface}=require('ethers');
const [file,action]=process.argv.slice(2);
const c=JSON.parse(fs.readFileSync(file,'utf8'));
if(c.chainId!==3448148188)throw Error('Nile config only');
const tron=new TronWeb({fullHost:'https://nile.trongrid.io'});
const hex=a=>'0x'+TronWeb.address.toHex(a).slice(2);
const artifacts=path.resolve(__dirname,'../build-tvm');
const methods={
 mint:{target:c.policy.token,artifact:'NileMockUSDT',method:'mint',args:[hex(c.policy.owner),String(c.policy.lifetimeBudget)],owner:c.deployer},
 approve:{target:c.policy.token,artifact:'NileMockUSDT',method:'approve',args:[hex(c.permit2),String(c.policy.lifetimeBudget)],owner:c.policy.owner},
 create:{target:c.factory,artifact:'Permit2PolicyFactory',method:'create',args:[[...['owner','token','treasury','operator'].map(k=>hex(c.policy[k])),...['maxPerOperation','maxPerDay','lifetimeBudget','validAfter','expiration','activationDeadline','policyId'].map(k=>c.policy[k])]],owner:c.deployer},
 execute:{target:c.spender,artifact:'Permit2PolicySpender',method:'execute',args:[String(c.executeAmount||1000000)],owner:c.policy.operator},
 revoke:{target:c.spender,artifact:'Permit2PolicySpender',method:'revoke',args:[],owner:c.policy.owner},
 pause:{target:c.spender,artifact:'Permit2PolicySpender',method:'setPaused',args:[true],owner:c.policy.owner}
};
const m=methods[action];if(!m)throw Error('Action: mint|approve|create|execute|revoke|pause');
if(!TronWeb.isAddress(m.owner)||!TronWeb.isAddress(m.target))throw Error('Set real Nile addresses in config');
const abi=JSON.parse(fs.readFileSync(path.join(artifacts,m.artifact+'.json'))).abi,iface=new Interface(abi);
const data=iface.encodeFunctionData(m.method,m.args),selector=iface.getFunction(m.method).format('sighash');
(async()=>{
 const r=await tron.fullNode.request('wallet/triggersmartcontract',{owner_address:m.owner,contract_address:m.target,function_selector:selector,parameter:data.slice(10),fee_limit:c.feeLimit||1000000000,call_value:0,visible:true},'post');
 if(!r.result?.result||!r.transaction)throw Error(JSON.stringify(r));
 const out=path.resolve(__dirname,'../unsigned-'+action+'.json');fs.writeFileSync(out,JSON.stringify(r.transaction,null,2));console.log(out);
})().catch(e=>{console.error(e.message);process.exitCode=1;});
