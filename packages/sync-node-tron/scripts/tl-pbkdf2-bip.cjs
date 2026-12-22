const { createHash, createHmac, createECDH, pbkdf2Sync } = require('node:crypto');
const { TronWeb, utils } = require('tronweb');

// 1) PBKDF2 cost per guess on this CPU (single thread), TronLink parameters vs OWASP 600k.
const salt = Buffer.alloc(32, 7);
for (const iterations of [10000, 600000]) {
  const n = iterations === 10000 ? 200 : 4, t = performance.now();
  for (let i = 0; i < n; i++) pbkdf2Sync(createHash('sha256').update('guess' + i + '<trlk>').digest('hex'), salt, iterations, 32, 'sha256');
  const ms = (performance.now() - t) / n;
  console.log(`PBKDF2-SHA256 x${iterations}: ${ms.toFixed(2)} ms/guess, ${(1000 / ms).toFixed(0)} guesses/s per CPU core`);
}

// 2) BIP39 -> BIP32 -> BIP44 m/44'/195'/0'/0/0 -> TRON address, by hand, using the public BIP39 test mnemonic.
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const mnemonic = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const seed = pbkdf2Sync(Buffer.from(mnemonic.normalize('NFKD')), Buffer.from('mnemonic'), 2048, 64, 'sha512');
console.log('seed           ', seed.toString('hex'));
let I = createHmac('sha512', 'Bitcoin seed').update(seed).digest();
let k = I.subarray(0, 32), c = I.subarray(32);
const pubCompressed = priv => {const e = createECDH('secp256k1'); e.setPrivateKey(priv); return e.getPublicKey(null, 'compressed');};
const H = 0x80000000;
for (const index of [44 + H, 195 + H, 0 + H, 0, 0]) {
  const data = index >= H ? Buffer.concat([Buffer.alloc(1), k]) : pubCompressed(k);
  const idx = Buffer.alloc(4); idx.writeUInt32BE(index >>> 0);
  I = createHmac('sha512', c).update(Buffer.concat([data, idx])).digest();
  k = Buffer.from(((BigInt('0x' + I.subarray(0, 32).toString('hex')) + BigInt('0x' + k.toString('hex'))) % N).toString(16).padStart(64, '0'), 'hex');
  c = I.subarray(32);
}
const e = createECDH('secp256k1'); e.setPrivateKey(k);
const pub = e.getPublicKey();
const hex = Buffer.from(utils.crypto.computeAddress(pub)).toString('hex');
console.log('public key     ', pub.toString('hex'));
console.log('address (hex)  ', hex);
console.log('address (T…)   ', TronWeb.address.fromHex(hex));
console.log('tronweb check  ', TronWeb.fromMnemonic(mnemonic, "m/44'/195'/0'/0/0").address);
const eth = TronWeb.fromMnemonic(mnemonic, "m/44'/60'/0'/0/0").address;
console.log("coinType 60    ", eth, '= 0x' + TronWeb.address.toHex(eth).slice(2));
