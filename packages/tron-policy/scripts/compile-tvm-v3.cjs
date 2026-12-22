// Compiles only src/Permit2PolicyV3.sol into build-tvm-v3/, leaving the delivered build-tvm/ unchanged.
const fs=require('node:fs'),path=require('node:path');
(async()=>{
const loaded=await require('./load-compiler.cjs')('tvm25',process.env.TRON_SOLJSON),compiler=loaded.compiler;
if(!compiler.version().startsWith('0.8.25')) throw Error('Expected TVM Solidity 0.8.25');
const file='src/Permit2PolicyV3.sol';
const input={language:'Solidity',sources:{[file]:{content:fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')}},settings:{optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'':['ast'],'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','evm.deployedBytecode.immutableReferences','metadata']}}}};
const output=JSON.parse(compiler.compile(JSON.stringify(input)));
const errors=(output.errors||[]).filter(x=>x.severity==='error'); if(errors.length) throw Error(errors.map(x=>x.formattedMessage).join('\n'));
const out=path.resolve(__dirname,'../build-tvm-v3');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'standard-input.json'),JSON.stringify(input,null,2));
fs.writeFileSync(path.join(out,'standard-output.json'),JSON.stringify(output,null,2));
fs.writeFileSync(path.join(out,'compiler.json'),JSON.stringify({version:compiler.version(),sha256:loaded.sha256,url:loaded.url},null,2));
const immutableNames={};
function scan(n){if(!n||typeof n!=='object')return;if(n.nodeType==='VariableDeclaration'&&n.mutability==='immutable')immutableNames[n.id]=n.name;for(const v of Object.values(n))if(Array.isArray(v))v.forEach(scan);else if(v&&typeof v==='object')scan(v);}
Object.values(output.sources).forEach(s=>scan(s.ast));
for(const [name,c] of Object.entries(output.contracts[file])) fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify({...c,immutableNames},null,2));
console.log('TVM compiled: '+Object.keys(output.contracts[file]).join(', ')+' ('+compiler.version()+')');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
