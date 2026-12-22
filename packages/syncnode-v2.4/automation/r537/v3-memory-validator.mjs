/**
 * Validate official-export V3 in memory (path 3). Never logs ciphertext/password.
 * Uses migration-v3.inspect — does not decrypt (password not available at clipboard stage).
 */
import {createHash} from 'node:crypto';
import {inspect} from '../../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';

/**
 * @param {Buffer|Uint8Array|string} rawUtf8 keystore JSON bytes or string
 * @param {object} [opts]
 * @param {string} [opts.expectedOwnerBase58] optional public address check against declared JSON address only when present
 * @returns {{ok:true,digestSha256:string,declaredAddress:string|null,version:3}}
 */
export function validateV3InMemory(rawUtf8,opts={}){
 // Never wipe the caller's buffer — caller owns lifetime (clipboard bridge zeros after encrypt).
 let text;
 if(Buffer.isBuffer(rawUtf8)||rawUtf8 instanceof Uint8Array){
  text=Buffer.from(rawUtf8).toString('utf8');
 }else if(typeof rawUtf8==='string'){
  text=rawUtf8;
 }else{
  throw Object.assign(Error('INVALID_V3_INPUT'),{code:'INVALID_V3_INPUT'});
 }
 if(!text||!text.trim())throw Object.assign(Error('CLIPBOARD_EMPTY'),{code:'CLIPBOARD_EMPTY'});
 let parsed;
 try{parsed=JSON.parse(text);}catch{throw Object.assign(Error('INVALID_V3_KEYSTORE'),{code:'INVALID_V3_KEYSTORE'});}
 if(!parsed||parsed.version!==3||!(parsed.crypto||parsed.Crypto)){
  throw Object.assign(Error('INVALID_V3_KEYSTORE'),{code:'INVALID_V3_KEYSTORE'});
 }
 const k=inspect(text);
 const declared=typeof k.address==='string'?k.address:null;
 if(opts.expectedOwnerBase58&&declared&&declared!==opts.expectedOwnerBase58){
  if(declared.startsWith('T')&&declared!==opts.expectedOwnerBase58){
   throw Object.assign(Error('OWNER_MISMATCH'),{code:'OWNER_MISMATCH'});
  }
 }
 const digestSha256=createHash('sha256').update(text,'utf8').digest('hex');
 return {ok:true,digestSha256,declaredAddress:declared,version:3};
}
