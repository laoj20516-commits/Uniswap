const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const pins={
 evm17:{file:'evm-0.8.17.cjs',url:'https://binaries.soliditylang.org/bin/soljson-v0.8.17+commit.8df45f5f.js',sha256:'617828e63be485c7cc2dbcbdd5a22b582b40fafaa41016ad595637b83c90656c'},
 tvm25:{file:'tvm-0.8.25.cjs',url:'https://github.com/tronprotocol/solidity/releases/download/tv_0.8.25/soljson.js',sha256:'70a068c5b090ef1b1b2410f92713eabc459501edfebb127034a46f9448d9d244'},
 // tronprotocol/solc-bin wasm/list.json entry 0.8.26+commit.733b4d28 (the compiler OpenZeppelin TRON 5.6.0 builds with).
 tvm26:{file:'tvm-0.8.26.cjs',url:'https://raw.githubusercontent.com/tronprotocol/solc-bin/main/wasm/soljson-v0.8.26+commit.733b4d28.js',sha256:'31fe546b9e6ad74e816d6406dcdb59f3af180f9c1145fd994bd5205d9c8465c1'}
};
module.exports=async function(kind,override){
 const pin=pins[kind];if(!pin)throw Error('Unknown compiler');
 const dir=path.resolve(__dirname,'../.compiler-cache');fs.mkdirSync(dir,{recursive:true});
 const file=override?path.resolve(override):path.join(dir,pin.file);
 if(!fs.existsSync(file)){
  if(override)throw Error('Compiler path does not exist');
  const r=await fetch(pin.url,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Compiler download HTTP '+r.status);
  const data=Buffer.from(await r.arrayBuffer());
  if(crypto.createHash('sha256').update(data).digest('hex')!==pin.sha256)throw Error('Compiler checksum mismatch');
  fs.writeFileSync(file,data);
 }
 const sha256=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 if(sha256!==pin.sha256)throw Error('Compiler checksum mismatch');
 return {compiler:require('solc/wrapper')(require(file)),file,sha256,url:pin.url};
};
module.exports.pins=pins;
