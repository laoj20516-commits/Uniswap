import test from 'node:test';
import assert from 'node:assert/strict';
import {AbiCoder,keccak256,TypedDataEncoder} from 'ethers';
import {verifySpender,approveBase,permitAndActivate} from '../scripts/wallet-client.mjs';
const A=n=>'0x'+n.toString(16).padStart(40,'0');
function fixture(){
 const c={chainId:3448148188,networkId:'0x'+'11'.repeat(32),factory:A(1),permit2:A(2),spender:A(3),factoryRuntimeHash:keccak256('0x6000'),permit2RuntimeHash:keccak256('0x6001'),tokenRuntimeHash:keccak256('0x6002'),feeLimit:1000000000,policy:{owner:A(4),token:A(5),treasury:A(6),operator:A(7),maxPerOperation:'1000000',maxPerDay:'2000000',lifetimeBudget:'5000000',validAfter:'100',expiration:'1000',activationDeadline:'500',policyId:'0x'+'22'.repeat(32)}};
 const p={...c.policy},log=[],state={active:0,base:'5000000',secondary:'0',expiry:'0',nonce:'0',wrongDomain:false};
 const h=keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32','address','uint256','address','bytes32','tuple(address,address,address,address,uint160,uint160,uint160,uint48,uint48,uint48,bytes32)'],[c.networkId,c.factory,2,c.permit2,c.permit2RuntimeHash,Object.values(c.policy)]));
 const read=v=>({call:async()=>typeof v==='function'?v():v});
 const send=fn=>({send:async()=>{fn();return 'tx';}});
 const factory={token:()=>read(c.policy.token),permit2:()=>read(c.permit2),networkId:()=>read(c.networkId),permit2CodeHash:()=>read(c.permit2RuntimeHash),spenderForHash:x=>read(x===h?c.spender:A(0))};
 const spender={factory:()=>read(c.factory),permit2:()=>read(c.permit2),VERSION:()=>read(2),policyHash:()=>read(h),policy:()=>read(p),state:()=>read(()=>state.active),activateByOwner:x=>send(()=>{assert.equal(x,h);state.active=1;log.push('activate');}),permitAndActivate:(x,permit,sig)=>send(()=>{assert.equal(x,h);assert.equal(permit[0][0],c.policy.token);assert.equal(permit[0][1],'5000000');assert.equal(sig,'signature');state.active=1;log.push('permitAndActivate');})};
 const permit={allowance:()=>read(()=>({amount:state.secondary,expiration:state.expiry,nonce:state.nonce})),DOMAIN_SEPARATOR:()=>read(()=>state.wrongDomain?'0x'+'00'.repeat(32):TypedDataEncoder.hashDomain({name:'Permit2',chainId:c.chainId,verifyingContract:c.permit2}))};
 const token={decimals:()=>read(6),allowance:()=>read(()=>state.base),approve:(a,n)=>send(()=>{assert.equal(a,c.permit2);assert.equal(n,'5000000');log.push('approve');})};
 const tw={address:{toHex:a=>'41'+a.replace(/^0x/,'')},defaultAddress:{base58:c.policy.owner},contract:(_,a)=>({[c.factory]:factory,[c.spender]:spender,[c.permit2]:permit,[c.policy.token]:token})[a],fullNode:{request:async(_,req)=>req.method==='eth_chainId'?{result:'0xcd8690dc'}:{result:{[c.factory]:'0x6000',[c.permit2]:'0x6001',[c.policy.token]:'0x6002'}[req.params[0]]}},trx:{getCurrentBlock:async()=>({block_header:{raw_data:{timestamp:200000}}}),_signTypedData:async(domain,types,msg)=>{assert.equal(domain.chainId,c.chainId);assert.equal(types.PermitDetails[3].name,'nonce');assert.equal(msg.spender,c.spender);assert.equal(msg.details.nonce,'0');log.push('signature');return 'signature';}}};
 return {c,p,tw,log,state,abis:{}};
}
test('trusted factory and every displayed field verified',async()=>{const f=fixture();await verifySpender(f.tw,f.c,f.abis);f.p.maxPerDay='9999999';await assert.rejects(verifySpender(f.tw,f.c,f.abis),/Policy field/);});
test('wrong wallet and code hash rejected',async()=>{let f=fixture();f.tw.defaultAddress.base58=A(99);await assert.rejects(verifySpender(f.tw,f.c,f.abis),/wallet/);f=fixture();f.c.factoryRuntimeHash='0x'+'00'.repeat(32);await assert.rejects(verifySpender(f.tw,f.c,f.abis),/Code hash/);});
test('zero-first base approval is explicit',async()=>{const f=fixture();f.state.base='1';await assert.rejects(approveBase(f.tw,f.c,f.abis),/reset/);f.state.base='0';await approveBase(f.tw,f.c,f.abis);assert.deepEqual(f.log,['approve']);});
test('signature precedes owner transaction and ACTIVE readback',async()=>{const f=fixture();const r=await permitAndActivate(f.tw,f.c,f.abis,'400');assert.deepEqual(f.log,['signature','permitAndActivate']);assert.equal(r.status,'STANDING ACTIVE');});
test('existing matching allowance recovers without another signature',async()=>{const f=fixture();f.state.secondary='5000000';f.state.expiry='1000';await permitAndActivate(f.tw,f.c,f.abis,'400');assert.deepEqual(f.log,['activate']);});
test('wrong domain and missing base allowance fail before signing',async()=>{let f=fixture();f.state.wrongDomain=true;await assert.rejects(permitAndActivate(f.tw,f.c,f.abis,'400'),/domain/);assert.equal(f.log.length,0);f=fixture();f.state.base='0';await assert.rejects(permitAndActivate(f.tw,f.c,f.abis,'400'),/base approval/);});
