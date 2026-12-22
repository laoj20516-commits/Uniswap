import{utils}from'tronweb';import{GENESIS,type Transaction}from'../src/core';import type{NodeReader}from'../src/lab-service';
export const KEY='1'.padStart(64,'0'),OWNER='417e5f4552091a69125d5dfcb7b8c2659029395bdf',TO='41'+'2'.repeat(40),NOW=1800000000000;
export function account(){return{address:OWNER,owner_permission:{type:0,id:0,threshold:1,keys:[{address:OWNER,weight:1}]},active_permission:[{type:2,id:2,threshold:1,keys:[{address:OWNER,weight:1}],operations:'03'+'00'.repeat(31)}]};}
export function transfer(amount=1,timestamp=NOW){const tx:Transaction={visible:false,txID:'',raw_data_hex:'',raw_data:{ref_block_bytes:'0064',ref_block_hash:'1234567812345678',timestamp,expiration:timestamp+60000,contract:[{type:'TransferContract' as Transaction['raw_data']['contract'][number]['type'],parameter:{type_url:'type.googleapis.com/protocol.TransferContract',value:{owner_address:OWNER,to_address:TO,amount}}}]}};const pb=utils.transaction.txJsonToPb(tx);tx.raw_data_hex=utils.transaction.txPbToRawDataHex(pb).toLowerCase();tx.txID=utils.transaction.txPbToTxID(pb).replace(/^0x/,'').toLowerCase();return tx;}
const txIdOf=(v:unknown)=>v&&typeof v==='object'&&'txID' in v?String(v.txID):'';
export class FakeNode implements NodeReader {calls=0;submits=0;value=account();stored:unknown;badAck=false;reject=false;buildAt=NOW;
 async genesis(){this.calls++;return GENESIS;}async account(){return structuredClone(this.value);}async build(){return transfer(1,this.buildAt);}
 async broadcast(tx:unknown){this.submits++;if(this.reject)return{code:'SIGERROR',txid:txIdOf(tx),message:'rejected'};this.stored=structuredClone(tx);if(this.badAck)throw Error('timeout');return{result:true,txid:txIdOf(tx)};}
 async transaction(){return this.stored?{...this.stored,ret:[{contractRet:'SUCCESS'}]}:{};}async receipt(){return this.stored?{id:txIdOf(this.stored),blockNumber:100,blockTimeStamp:NOW}:{};}async head(){return 100;}
}
