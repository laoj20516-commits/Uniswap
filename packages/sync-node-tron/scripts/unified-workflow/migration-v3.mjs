import {createRequire} from 'node:module';
const {decryptKeystore}=createRequire(import.meta.url)('../tl-keyring-match-verify.cjs');
import {deriveOwnerHex41} from '../local-wallet-keyfile.mjs';
import {hexAddress} from './policy.mjs';
const declaredAddress=a=>hexAddress(hex(a,40)?'41'+a:a);
const addressOf=key=>deriveOwnerHex41(key.toString('hex'));

const hex=(x,n)=>typeof x==='string'&&new RegExp('^[0-9a-fA-F]{'+n+'}$').test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
/** Node crypto.scrypt maxmem used by frozen path 3. Covers observed TronLink N=65536,r=8 (~64 MiB) and the inspect ceiling 128·N·r ≤ 256 MiB. */
export const SCRYPT_MAXMEM_BYTES=512*1024*1024;
/** Observed TronLink official export scrypt work factor (N) from the verified wallet-A Keystore. */
export const TRONLINK_SCRYPT_N=65536;
export function strictJson(text){
  const parsed=JSON.parse(text);
  const tokens=text.match(/"(?:\\.|[^"\\])*"|[{}\[\]:,]|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null/g)??[];
  let i=0;
  function value(depth){
    if(depth>16)throw Error('JSON_DEPTH');
    const token=tokens[i++];
    if(token==='{'){
      const keys=new Set();
      while(tokens[i]!=='}'){
        const key=JSON.parse(tokens[i++]);if(keys.has(key))throw Error('JSON_DUPLICATE');keys.add(key);i++;value(depth+1);if(tokens[i]===',')i++;
      }i++;
    }else if(token==='['){while(tokens[i]!==']'){value(depth+1);if(tokens[i]===',')i++;}i++;}
  }
  value(0);return parsed;
}
// Bounded V3 input validation only. KDF values come from the supplied JSON, not inferred wallet defaults.
export function inspect(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>65536)throw Error('KEYSTORE_SIZE');
  let k;try{k=strictJson(text);}catch{throw Error('KEYSTORE_JSON');}
  if(!k||k.version!==3||Boolean(k.crypto)===Boolean(k.Crypto))throw Error('KEYSTORE_VERSION');
  if(['privateKey','privateKeyHex','mnemonic','mnemonicPhrase','password','seed'].some(field=>Object.hasOwn(k,field)))throw Error('KEYSTORE_PLAINTEXT_FIELD');
  const c=k.crypto??k.Crypto,p=c.kdfparams;
  if(c.cipher!=='aes-128-ctr'||!hex(c.ciphertext,64)||!hex(c.cipherparams?.iv,32)||!hex(c.mac,64))throw Error('KEYSTORE_CIPHER');
  if(!p||p.dklen!==32||! /^(?:[0-9a-fA-F]{2}){16,64}$/.test(p.salt))throw Error('KEYSTORE_KDF');
  if(c.kdf==='scrypt'){
    // Observed TronLink export: N=65536,r=8,p=1 (~64 MiB). Ceiling keeps 128·N·r ≤ 256 MiB under SCRYPT_MAXMEM_BYTES.
    if(!integer(p.n,1024,262144)||(p.n&(p.n-1))!==0||!integer(p.r,1,8)||!integer(p.p,1,4)||128*p.n*p.r>268435456||p.n*p.r*p.p>8388608)throw Error('KEYSTORE_KDF');
    if(128*p.n*p.r>SCRYPT_MAXMEM_BYTES)throw Error('KEYSTORE_KDF');
  }else if(c.kdf==='pbkdf2'){
    if((p.prf!==undefined&&p.prf!=='hmac-sha256')||!integer(p.c,1000,2000000))throw Error('KEYSTORE_KDF');
  }else throw Error('KEYSTORE_KDF');
  // Match the existing backup path: ETH 40-hex, TRON hex41 or Base58 metadata.
  if(k.address!==undefined){try{declaredAddress(k.address);}catch{throw Error('KEYSTORE_ADDRESS_FORMAT');}}
  return k;
}
export function decrypt(text,password){
  const k=inspect(text),c=k.crypto??k.Crypto,p=c.kdfparams;
  if(typeof password!=='string'||!Buffer.byteLength(password)||Buffer.byteLength(password)>1024)throw Error('PASSWORD_SIZE');
  // Validation bounds input; V3 KDF/MAC/AES operations use frozen path 3 (tl-keyring-match-verify maxmem = SCRYPT_MAXMEM_BYTES).
  const privateKeyHex=decryptKeystore(text,password);
  let key;
  try{
    if(!/^[0-9a-f]{64}$/.test(privateKeyHex))throw Error('KEYSTORE_KEY');
    key=Buffer.from(privateKeyHex,'hex');const address=addressOf(key);
    const addressDeclared=k.address!==undefined?declaredAddress(k.address):null;
    // Declared JSON address is not trusted alone; derived address from P is the authority.
    if(addressDeclared!==null&&addressDeclared!==address)throw Error('KEYSTORE_ADDRESS');
    return {key:Buffer.from(key),address,addressDeclared};
  }finally{key?.fill(0);}
}
