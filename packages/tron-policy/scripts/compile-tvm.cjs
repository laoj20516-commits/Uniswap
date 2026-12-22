const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
(async()=>{
const loaded=await require('./load-compiler.cjs')('tvm25',process.env.TRON_SOLJSON),compiler=loaded.compiler;
if(!compiler.version().startsWith('0.8.25')) throw Error('Expected TVM Solidity 0.8.25');
const sources={}; for(const f of fs.readdirSync(path.resolve(__dirname,'../src'))) if(f.endsWith('.sol')) sources['src/'+f]={content:fs.readFileSync(path.resolve(__dirname,'../src',f),'utf8')};
const input={language:'Solidity',sources,settings:{optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'':['ast'],'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','evm.deployedBytecode.immutableReferences','metadata']}}}};
const output=JSON.parse(compiler.compile(JSON.stringify(input)));
const errors=(output.errors||[]).filter(x=>x.severity==='error'); if(errors.length) throw Error(errors.map(x=>x.formattedMessage).join('\n'));
const out=path.resolve(__dirname,'../build-tvm');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'standard-input.json'),JSON.stringify(input,null,2));
fs.writeFileSync(path.join(out,'standard-output.json'),JSON.stringify(output,null,2));
fs.writeFileSync(path.join(out,'compiler.json'),JSON.stringify({version:compiler.version(),sha256:loaded.sha256,url:loaded.url},null,2));
const immutableNames={};
function scan(n){if(!n||typeof n!=='object')return;if(n.nodeType==='VariableDeclaration'&&n.mutability==='immutable')immutableNames[n.id]=n.name;for(const v of Object.values(n))if(Array.isArray(v))v.forEach(scan);else if(v&&typeof v==='object')scan(v);}
Object.values(output.sources).forEach(s=>scan(s.ast));
for(const contracts of Object.values(output.contracts)) for(const [name,c] of Object.entries(contracts)) fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify({...c,immutableNames},null,2));
console.log('TVM compiled: '+Object.keys(output.contracts).join(', '));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
