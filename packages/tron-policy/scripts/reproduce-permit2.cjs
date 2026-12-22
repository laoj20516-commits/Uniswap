const fs=require('node:fs'),path=require('node:path');
const {keccak256,id,AbiCoder}=require('ethers');
const {TronWeb}=require('tronweb');
(async()=>{
const loaded=await require('./load-compiler.cjs')('evm17',process.env.EVM_SOLJSON),solc=loaded.compiler;
const sources={};
function walk(dir,prefix){for(const f of fs.readdirSync(dir,{withFileTypes:true})){const key=prefix+'/'+f.name;if(f.isDirectory() && f.name!=='test')walk(path.join(dir,f.name),key);else if(f.isFile() && f.name.endsWith('.sol'))sources[key]={content:fs.readFileSync(path.join(dir,f.name),'utf8')};}}
let input;
if(process.env.PERMIT2_SOURCE){const root=path.resolve(process.env.PERMIT2_SOURCE);walk(path.join(root,'contracts'),'contracts');walk(path.join(root,'lib/solmate/src'),'solmate/src');input={language:'Solidity',sources,settings:{optimizer:{enabled:true,runs:999999},viaIR:true,outputSelection:{'*':{'':['ast'],'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','evm.deployedBytecode.immutableReferences']}}}};}
else input=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../verification/permit2-standard-input.json'),'utf8'));
const output=JSON.parse(solc.compile(JSON.stringify(input)));
if((output.errors||[]).some(x=>x.severity==='error'))throw Error(JSON.stringify(output.errors));
const c=output.contracts['contracts/Permit2.sol'].Permit2;
const out=path.resolve(__dirname,'../verification');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'Permit2.evm.json'),JSON.stringify({abi:c.abi,bytecode:c.evm.bytecode,deployedBytecode:c.evm.deployedBytecode},null,2));
fs.writeFileSync(path.join(out,'permit2-standard-input.json'),JSON.stringify(input,null,2));
const nile=process.env.TRON_NETWORK==='nile',chainId=nile?3448148188:728126428;
const chain=JSON.parse(fs.readFileSync(path.join(out,nile?'permit2-nile.json':'permit2.json'),'utf8'));
const strip=x=>{x=x.replace(/^0x/,'');const n=parseInt(x.slice(-4),16);if(!Number.isInteger(n)||n<1||n>256||x.length<=(n+2)*2)throw Error('Invalid metadata length');const metadata=x.slice(-(n+2)*2,-4);if(!/^(a1|a2|a3)/i.test(metadata))throw Error('Invalid CBOR map');return x.slice(0,-(n+2)*2);};
const actual=chain.contract.bytecode;
const result={compiler:solc.version(),compiledCreationBytes:c.evm.bytecode.object.length/2,onChainCreationBytes:actual.length/2,exactCreationMatch:actual.toLowerCase()===c.evm.bytecode.object.toLowerCase(),creationWithoutMetadataMatch:strip(actual).toLowerCase()===strip(c.evm.bytecode.object).toLowerCase(),immutableReferences:c.evm.deployedBytecode.immutableReferences};
const variables={};
function scan(n){if(!n||typeof n!=='object')return;if(n.nodeType==='VariableDeclaration'&&n.mutability==='immutable')variables[n.id]=n.name;for(const v of Object.values(n))if(Array.isArray(v))v.forEach(scan);else if(v&&typeof v==='object')scan(v);}
Object.values(output.sources).forEach(s=>scan(s.ast));
const coder=AbiCoder.defaultAbiCoder(),address='0x'+TronWeb.address.toHex(chain.contract.contract_address).slice(2);
const domain=keccak256(coder.encode(['bytes32','bytes32','uint256','address'],[id('EIP712Domain(string name,uint256 chainId,address verifyingContract)'),id('Permit2'),chainId,address]));
let runtime=c.evm.deployedBytecode.object;
for(const [astId,refs] of Object.entries(c.evm.deployedBytecode.immutableReferences)) {
  const name=variables[astId];const value=name==='_CACHED_CHAIN_ID'?coder.encode(['uint256'],[chainId]).slice(2):name==='_CACHED_DOMAIN_SEPARATOR'?domain.slice(2):null;
  if(!value)throw Error('Unrecognized immutable '+name);
  for(const r of refs){if(r.length!==32)throw Error('Unexpected immutable width');runtime=runtime.slice(0,r.start*2)+value+runtime.slice((r.start+r.length)*2);}
}
result.runtimeWithVerifiedImmutablesMatches=runtime.toLowerCase()===chain.runtime.result.slice(2).toLowerCase();
result.runtimeWithoutMetadataMatches=strip(runtime).toLowerCase()===strip(chain.runtime.result).toLowerCase();
result.sourceCommit=process.env.PERMIT2_COMMIT||'67b1f91662424416e50d05d734f9fd3856039cc5';
result.onChainRuntimeHash=keccak256(chain.runtime.result);
fs.writeFileSync(path.join(out,nile?'reproduction-nile.json':'reproduction.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
if(!result.creationWithoutMetadataMatch||!result.runtimeWithoutMetadataMatches)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
