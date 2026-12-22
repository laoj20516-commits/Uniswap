/**
 * Build a TronLink-shaped V3 keystore for tests.
 * Verified wallet-A export: version 3, aes-128-ctr, scrypt N=65536 r=8 p=1, address hex41 (41…).
 * Encrypts with ethers (same cipher/KDF), then rewrites `address` to TRON hex41 like the official app.
 */
import {ethers} from '../../scripts/unified-workflow/tron-adapters.mjs';
import {deriveOwnerHex41} from '../../scripts/local-wallet-keyfile.mjs';
import {TRONLINK_SCRYPT_N} from '../../scripts/unified-workflow/migration-v3.mjs';

export const WALLET_A_BASE58='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
export const WALLET_A_HEX41='411cd0003aa1d04336de69f4adbb6d25e043211dda';

export function tronlinkV3Keystore(privateKeyHex,password,{n=TRONLINK_SCRYPT_N,r=8,p=1}={}){
  const key=privateKeyHex.replace(/^0x/i,'');
  const json=JSON.parse(ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+key),password,{scrypt:{N:n,r,p}}));
  const crypto=json.crypto??json.Crypto;
  const out={
    address:deriveOwnerHex41(key),
    crypto:{
      cipher:'aes-128-ctr',
      cipherparams:{iv:String(crypto.cipherparams.iv).toLowerCase()},
      ciphertext:String(crypto.ciphertext).toLowerCase(),
      kdf:'scrypt',
      kdfparams:{
        dklen:32,
        n:crypto.kdfparams.n,
        r:crypto.kdfparams.r,
        p:crypto.kdfparams.p,
        salt:String(crypto.kdfparams.salt).toLowerCase(),
      },
      mac:String(crypto.mac).replace(/^0x/i,'').toLowerCase(),
    },
    id:json.id,
    version:3,
  };
  return JSON.stringify(out);
}

/** Format-only shell matching verified TronLink export: wallet A hex41 + N=65536. */
export function tronlinkV3ShellForWalletA({n=TRONLINK_SCRYPT_N}={}){
  return JSON.stringify({
    address:WALLET_A_HEX41,
    crypto:{
      cipher:'aes-128-ctr',
      cipherparams:{iv:'a'.repeat(32)},
      ciphertext:'b'.repeat(64),
      kdf:'scrypt',
      kdfparams:{dklen:32,n,r:8,p:1,salt:'c'.repeat(64)},
      mac:'d'.repeat(64),
    },
    id:'00000000-0000-4000-8000-000000000001',
    version:3,
  });
}
