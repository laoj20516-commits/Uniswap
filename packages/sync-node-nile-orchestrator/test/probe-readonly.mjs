import { NileNode } from '../src/nile.mjs';
const node = new NileNode();
try {
  const genesis = await node.identity();
  const version = await node.nodeVersion();
  const head = await node.solidHead();
  console.log(JSON.stringify({readOnly:true, genesis, version, solidHeight:head.block_header?.raw_data?.number, multiContractAtomicPath:false}, null, 2));
} catch (e) { console.error(JSON.stringify({readOnly:true, verified:false, error:String(e)})); process.exitCode=1; }
