// Bundle with ethers@6.17.0. Pass an injected TronLink tronWeb, never a server signer.
import {AbiCoder,keccak256,TypedDataEncoder} from 'ethers';
const coder=AbiCoder.defaultAbiCoder();
const tuple='tuple(address,address,address,address,uint160,uint160,uint160,uint48,uint48,uint48,bytes32)';
const fields=['owner','token','treasury','operator','maxPerOperation','maxPerDay','lifetimeBudget','validAfter','expiration','activationDeadline','policyId'];
const addr=(tw,a)=>'0x'+tw.address.toHex(a).slice(2).toLowerCase();
const equalAddr=(tw,a,b)=>addr(tw,a)===addr(tw,b);
async function runtimeHash(tw,a){const r=await tw.fullNode.request('jsonrpc',{jsonrpc:'2.0',id:1,method:'eth_getCode',params:[addr(tw,a),'latest']},'post');if(!r.result||r.result==='0x')throw Error('Missing code');return keccak256(r.result);}
/** config is a trusted, independently reviewed manifest. Never source trust hashes from an untrusted server response. */
export async function verifySpender(tw,config,abis){
 const chain=await tw.fullNode.request('jsonrpc',{jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]},'post');
 if(BigInt(chain.result)!==BigInt(config.chainId))throw Error('Wrong network');
 if(!tw.defaultAddress?.base58||!equalAddr(tw,tw.defaultAddress.base58,config.policy.owner))throw Error('Wrong wallet owner');
 for(const [a,hash] of [[config.factory,config.factoryRuntimeHash],[config.permit2,config.permit2RuntimeHash],[config.policy.token,config.tokenRuntimeHash]])if(await runtimeHash(tw,a)!==hash)throw Error('Code hash mismatch');
 const factory=tw.contract(abis.factory,config.factory),s=tw.contract(abis.spender,config.spender);
 if(!equalAddr(tw,await factory.token().call(),config.policy.token)||!equalAddr(tw,await factory.permit2().call(),config.permit2))throw Error('Factory configuration');
 if((await factory.networkId().call()).toLowerCase()!==config.networkId.toLowerCase())throw Error('Network domain');
 if((await factory.permit2CodeHash().call()).toLowerCase()!==config.permit2RuntimeHash.toLowerCase())throw Error('Factory Permit2 pin');
 const values=fields.map((k,i)=>i<4?addr(tw,config.policy[k]):config.policy[k]);
 const h=keccak256(coder.encode(['bytes32','address','uint256','address','bytes32',tuple],[config.networkId,addr(tw,config.factory),2,addr(tw,config.permit2),config.permit2RuntimeHash,values]));
 if(!equalAddr(tw,await factory.spenderForHash(h).call(),config.spender))throw Error('Not factory registered');
 if(!equalAddr(tw,await s.factory().call(),config.factory)||!equalAddr(tw,await s.permit2().call(),config.permit2))throw Error('Spender configuration');
 if(BigInt((await s.VERSION().call()).toString())!==2n||(await s.policyHash().call()).toLowerCase()!==h)throw Error('Policy hash mismatch');
 const p=await s.policy().call();
 fields.forEach((k,i)=>{const actual=p[k]??p[i],expected=config.policy[k];if(i<4?!equalAddr(tw,actual,expected):i===10?actual.toLowerCase()!==expected.toLowerCase():BigInt(actual.toString())!==BigInt(expected))throw Error('Policy field: '+k);});
 return {s,h,permit:tw.contract(abis.permit2,config.permit2),token:tw.contract(abis.token,config.policy.token)};
}
/** First independent transaction. Calling again with a nonzero allowance fails closed; show explicit zero-reset separately. */
export async function approveBase(tw,config,abis){
 const {token}=await verifySpender(tw,config,abis);
 if(BigInt((await token.decimals().call()).toString())!==6n)throw Error('Token decimals');
 const a=BigInt((await token.allowance(config.policy.owner,config.permit2).call()).toString());
 const budget=BigInt(config.policy.lifetimeBudget);
 if(a===budget)return {alreadyApproved:true};
 if(a!==0n)throw Error('Existing nonzero allowance: explicitly reset to zero before changing');
 return token.approve(config.permit2,budget.toString()).send({feeLimit:config.feeLimit,shouldPollResponse:true});
}
/** Two distinct wallet confirmations: Permit2 typed signature, then owner activation transaction. */
export async function permitAndActivate(tw,config,abis,sigDeadline){
 const {s,h,permit,token}=await verifySpender(tw,config,abis);
 const budget=BigInt(config.policy.lifetimeBudget);
 if(BigInt((await token.allowance(config.policy.owner,config.permit2).call()).toString())<budget)throw Error('Confirm base approval first');
 if(BigInt((await s.state().call()).toString())!==0n)throw Error('Not waiting');
 const block=await tw.trx.getCurrentBlock(),now=BigInt(Math.floor(block.block_header.raw_data.timestamp/1000));
 if(BigInt(sigDeadline)<now||BigInt(sigDeadline)>BigInt(config.policy.activationDeadline))throw Error('Signature deadline');
 const a=await permit.allowance(config.policy.owner,config.policy.token,config.spender).call();
 const nonce=(a.nonce??a[2]).toString();
 // A submitted/front-run valid permit needs only explicit owner activation.
 if(BigInt((a.amount??a[0]).toString())===budget&&BigInt((a.expiration??a[1]).toString())===BigInt(config.policy.expiration)){
  await s.activateByOwner(h).send({feeLimit:config.feeLimit,shouldPollResponse:true});
 }else{
  const domain={name:'Permit2',chainId:Number(config.chainId),verifyingContract:addr(tw,config.permit2)};
  if((await permit.DOMAIN_SEPARATOR().call()).toLowerCase()!==TypedDataEncoder.hashDomain(domain))throw Error('Permit2 domain mismatch');
  const types={PermitDetails:[{name:'token',type:'address'},{name:'amount',type:'uint160'},{name:'expiration',type:'uint48'},{name:'nonce',type:'uint48'}],PermitSingle:[{name:'details',type:'PermitDetails'},{name:'spender',type:'address'},{name:'sigDeadline',type:'uint256'}]};
  const message={details:{token:addr(tw,config.policy.token),amount:budget.toString(),expiration:String(config.policy.expiration),nonce},spender:addr(tw,config.spender),sigDeadline:String(sigDeadline)};
  const signature=await tw.trx._signTypedData(domain,types,message);
  await verifySpender(tw,config,abis); // Wallet/network may change during the prompt.
  await s.permitAndActivate(h,[[config.policy.token,budget.toString(),String(config.policy.expiration),nonce],config.spender,String(sigDeadline)],signature).send({feeLimit:config.feeLimit,shouldPollResponse:true});
 }
 if(BigInt((await s.state().call()).toString())!==1n)throw Error('Activation not confirmed');
 return {status:'STANDING ACTIVE',policyHash:h};
}
/** Wallet signs a freshly prepared unsigned Nile transaction. Call only from a user action. */
export async function signAndBroadcastNileDeployment(tw,tx){
 const c=await tw.fullNode.request('jsonrpc',{jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]},'post');
 if(BigInt(c.result)!==3448148188n)throw Error('Nile only');
 if(tx.signature?.length)throw Error('Expected unsigned transaction');
 const contracts=tx.raw_data?.contract;if(contracts?.length!==1||contracts[0].type!=='CreateSmartContract')throw Error('Expected deployment');
 if(!equalAddr(tw,contracts[0].parameter.value.owner_address,tw.defaultAddress.base58))throw Error('Wrong deployment owner');
 // Inspect source/artifact and constructor values before passing this transaction here.
 return tw.trx.sendRawTransaction(await tw.trx.sign(tx));
}
