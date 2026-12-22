const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const dir=path.join(root,'contracts/nile/TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf/reproduction');
const compilerFile=path.join(dir,'compiler/tron-solc-0.4.25.cjs');
const compilerManifest=JSON.parse(fs.readFileSync(path.join(dir,'compiler/manifest.json')));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(sha(fs.readFileSync(compilerFile)),compilerManifest.sha256,'Compiler checksum');
const solc=require('solc/wrapper')(require(compilerFile));
assert.equal(solc.version(),compilerManifest.actualVersion,'Compiler actual version');
const sources={};
for(const name of fs.readdirSync(path.join(dir,'sources')).filter(n=>n.endsWith('.sol')).sort())sources[name]={content:fs.readFileSync(path.join(dir,'sources',name),'utf8')};
const input={language:'Solidity',sources,settings:{optimizer:{enabled:false,runs:0},outputSelection:{'*':{'*':['abi','metadata','evm.bytecode','evm.deployedBytecode']}}}};
const output=JSON.parse(solc.compileStandardWrapper(JSON.stringify(input)));
assert.equal((output.errors??[]).filter(e=>e.severity==='error').length,0,'Compiler errors');
const c=output.contracts['TetherToken.sol'].TetherToken;
const reference=fs.readFileSync(path.join(dir,'../runtime-bytecode.hex'),'utf8').trim();
const deployment=fs.readFileSync(path.join(dir,'../deployment-bytecode.hex'),'utf8').trim();
const explorer=JSON.parse(fs.readFileSync(path.join(dir,'explorer-source.response.json'))).data;
const runtime=c.evm.deployedBytecode.object;
// Only accept the explicitly recognised Solidity 0.4 bzzr0 trailer; never trim arbitrary code.
function split(hex){const size=parseInt(hex.slice(-4),16)+2;const metadata=hex.slice(-size*2);assert.equal(size,43);assert.ok(metadata.startsWith('a165627a7a72305820')&&metadata.endsWith('0029'));return {code:hex.slice(0,-size*2),metadata};}
const a=split(runtime),b=split(reference);
assert.equal(a.code,b.code,'Runtime executable code differs');
const creation=c.evm.bytecode.object;
const constructed=creation+explorer.constructor_params;
assert.equal(constructed.length,deployment.length,'Deployment length');
const metaOffset=creation.length-86;
assert.equal(constructed.slice(0,metaOffset),deployment.slice(0,metaOffset),'Creation/init executable code differs');
assert.equal(constructed.slice(metaOffset+86),deployment.slice(metaOffset+86),'Constructor arguments differ');
assert.deepEqual(c.abi,JSON.parse(explorer.abi),'Compiled ABI differs');
const supplied=fs.readFileSync(path.join(dir,'../references/source.original.sol'),'utf8');
assert.equal(supplied.replace(/\r\n/g,'\n'),sources['TetherToken.sol'].content.replace(/\r\n/g,'\n'),'Supplied main source differs');
fs.mkdirSync(path.join(dir,'build'),{recursive:true});
const write=(name,v)=>fs.writeFileSync(path.join(dir,'build',name),v);
write('standard-input.json',JSON.stringify(input,null,2)+'\n');write('standard-output.json',JSON.stringify(output,null,2)+'\n');
write('runtime.compiled.hex',runtime+'\n');write('creation.compiled.hex',creation+'\n');write('deployment-with-args.compiled.hex',constructed+'\n');
write('metadata.compiled.json',c.metadata+'\n');write('abi.compiled.json',JSON.stringify(c.abi,null,2)+'\n');
const report={schema:1,sourceCompilationPerformed:true,compiler:solc.version(),explorerCompilerLabel:explorer.compiler,
  suppliedMainMatchesAfterLineEndingNormalization:true,sources:Object.fromEntries(Object.entries(sources).map(([n,s])=>[n,sha(Buffer.from(s.content))])),
  runtimeBytes:runtime.length/2,executableBytes:a.code.length/2,runtimeExecutableExact:true,initExecutableAndConstructorArgumentsExact:true,abiExact:true,
  fullRuntimeExact:runtime===reference,fullDeploymentWithArgumentsExact:constructed===deployment,
  metadataOnlyDifference:a.metadata!==b.metadata,metadataBytes:43,onChainMetadata:b.metadata,compiledMetadata:a.metadata,
  originalFilesUntouched:true,limitation:'Executable code and constructor args match. Full bytecode hashes do not match because metadata differs; compiler output has not been patched or copied from chain.'};
fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({sourceCompilationPerformed:true,runtimeExecutableExact:report.runtimeExecutableExact,fullRuntimeExact:report.fullRuntimeExact,fullDeploymentWithArgumentsExact:report.fullDeploymentWithArgumentsExact,metadataOnlyDifference:report.metadataOnlyDifference,executableBytes:report.executableBytes}));
