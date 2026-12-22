import{it,expect}from'vitest';import{utils}from'tronweb';
import{validateTransfer,withReviewLifetime,TRANSFER_LIFETIME_MS,type Transaction}from'../src/core';import{NOW,transfer}from'./fixture';
const display={action:'TRX_TRANSFER' as const};
function reencode(tx:Transaction,expiration:number){const copy=structuredClone(tx);copy.raw_data.expiration=expiration;const pb=utils.transaction.txJsonToPb(copy);copy.raw_data_hex=utils.transaction.txPbToRawDataHex(pb).toLowerCase();copy.txID=utils.transaction.txPbToTxID(pb).replace(/^0x/,'').toLowerCase();return copy;}

it('should give a built transfer a review lifetime with a consistent txID and unchanged content',()=>{
 const built=transfer(),reviewed=withReviewLifetime(built);
 expect(reviewed.raw_data.expiration).toBe(built.raw_data.timestamp+TRANSFER_LIFETIME_MS);
 expect(reviewed.txID).not.toBe(built.txID);expect(utils.transaction.txCheck(reviewed)).toBe(true);
 expect({...reviewed.raw_data,expiration:0}).toEqual({...built.raw_data,expiration:0});
});
it('should accept the reviewed transfer for its whole lifetime and reject it once expired',()=>{
 const reviewed=withReviewLifetime(transfer());
 expect(()=>validateTransfer(reviewed,display,NOW+9*60000)).not.toThrow();
 expect(()=>validateTransfer(reviewed,display,NOW+TRANSFER_LIFETIME_MS)).toThrow('expired');
});
it('should reject a transfer whose lifetime exceeds the review window or whose timestamp is in the future',()=>{
 const built=transfer();
 expect(()=>validateTransfer(reencode(built,built.raw_data.timestamp+TRANSFER_LIFETIME_MS+1),display,NOW)).toThrow('expired');
 expect(()=>validateTransfer(built,display,NOW-6000)).toThrow('expired');
});
