import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {utils} from 'tronweb';
import {address} from './policy.mjs';
export const DEPLOY_TX='bdcdf7400c577ada7fad9a2a8b1203fcb1950aeb00ce2bf7eacd46992d49e472';
export const DEPLOY_BLOCK_ID='00000000006c1fb27d94be6c40b73fe40a8128807d119b70a70c07c7df94db63';
const sha=b=>createHash('sha256').update(b).digest();
function varint(n){let v=BigInt(n);assert.ok(v>=0n);const bytes=[];while(v>127n){bytes.push(Number(v&127n)|128);v>>=7n;}bytes.push(Number(v));return Buffer.from(bytes);}
function field(id,value,bytes=false){if(value===undefined||value===null||value===0||value==='')return Buffer.alloc(0);if(bytes){const b=Buffer.from(value,'hex');return Buffer.concat([varint((id<<3)|2),varint(b.length),b]);}assert.ok(Number.isSafeInteger(value));return Buffer.concat([varint(id<<3),varint(value)]);}
export function headerBytes(r){
  const allowed=['timestamp','txTrieRoot','parentHash','number','witness_id','witness_address','version','accountStateRoot'];
  assert.ok(Object.keys(r).every(k=>allowed.includes(k)),'Unknown header field');
  return Buffer.concat([field(1,r.timestamp),field(2,r.txTrieRoot,true),field(3,r.parentHash,true),field(7,r.number),field(8,r.witness_id),field(9,r.witness_address,true),field(10,r.version),field(11,r.accountStateRoot,true)]);
}
export function verifyHistoricalBundle({transaction:tx,receipt,block,solidHead,genesis}, {deployment,runtime,genesisID,contract}) {
  assert.equal(genesis.blockID,genesisID,'Wrong genesis');assert.equal(tx.txID,DEPLOY_TX);
  assert.equal(block.blockID,DEPLOY_BLOCK_ID,'Historical header differs from pinned two-endpoint observation');assert.equal(receipt.blockNumber,7086002);
  assert.equal(sha(Buffer.from(tx.raw_data_hex,'hex')).toString('hex'),tx.txID,'Raw txID');assert.ok(utils.transaction.txCheck(tx),'Transaction JSON/protobuf mismatch');
  assert.equal(tx.raw_data.contract.length,1);const c=tx.raw_data.contract[0];assert.equal(c.type,'CreateSmartContract');
  assert.equal(c.parameter.value.new_contract.bytecode,deployment,'Deployment payload mismatch');
  assert.equal(receipt.id,tx.txID);assert.equal(address(receipt.contract_address),address(contract));
  assert.equal(receipt.receipt.result,'SUCCESS');assert.ok(!receipt.result||receipt.result==='SUCESS');
  assert.equal(receipt.contractResult.length,1);assert.equal(receipt.contractResult[0],runtime,'Historical runtime mismatch');
  const offset=deployment.indexOf(runtime);assert.ok(offset>=0&&offset%2===0,'Runtime not in initialization payload');
  const r=block.block_header.raw_data;assert.equal(r.number,receipt.blockNumber);assert.equal(r.timestamp,receipt.blockTimeStamp);
  assert.ok(solidHead.block_header.raw_data.number>=r.number,'Block not covered by solid head');
  // This historical deployment block has a single leaf. Reject general blocks instead of assuming txIDs are Merkle leaves.
  assert.equal(block.transactions.length,1,'This verifier requires the recorded single-transaction block');
  assert.deepEqual(block.transactions[0].raw_data,tx.raw_data);assert.deepEqual(block.transactions[0].signature,tx.signature);assert.deepEqual(block.transactions[0].ret,tx.ret);
  assert.deepEqual(tx.ret,[{contractRet:'SUCCESS'}]);
  const pb=utils.transaction.txJsonToPb(tx);pb.setSignatureList(tx.signature.map(s=>Buffer.from(s,'hex')));
  const ret=new globalThis.TronWebProto.Transaction.Result();ret.setContractret(1);pb.setRetList([ret]);
  const serialized=Buffer.from(pb.serializeBinary()),leaf=sha(serialized).toString('hex');
  assert.equal(leaf,r.txTrieRoot,'Full-transaction Merkle leaf/root mismatch');
  const rawHeader=headerBytes(r),headerHash=sha(rawHeader);const height=Buffer.alloc(8);height.writeBigUInt64BE(BigInt(r.number));
  const blockID=Buffer.concat([height,headerHash.subarray(8)]).toString('hex');assert.equal(blockID,block.blockID,'Header block ID');
  const signer=address(utils.crypto.ecRecover(headerHash.toString('hex'),block.block_header.witness_signature));
  assert.equal(signer,address(r.witness_address),'Block witness signature differs');
  const creator=address(utils.crypto.ecRecover(tx.txID,tx.signature[0]));assert.equal(creator,address(c.parameter.value.owner_address));
  return {txID:tx.txID,blockNumber:r.number,blockID,transactionHashVerified:true,singleLeafMerkleRootVerified:true,
    headerHashVerified:true,headerWitnessSignatureVerified:true,creatorSignatureVerified:true,
    deploymentBytecodeExact:true,historicalReceiptRuntimeExact:true,runtimeEmbeddedAtByte:offset/2,
    solidReceiptAvailable:true,consensusValidatedLocally:false,stateTrieProofAvailable:false,
    trustBoundary:'Block inclusion is cryptographically checked against the supplied signed header. Solidification and receipt runtime rely on queried public node views; no complete historical witness schedule/consensus chain or state trie proof is claimed.'};
}
