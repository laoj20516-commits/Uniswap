import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findKdfStores, applyMovImm, decodeStrW } = require('../scripts/tl-apk-kdf-params.cjs');

function encodeAdrp(rd, pc, target) {
  const immPages = ((target & ~0xfff) - (pc & ~0xfff)) >> 12;
  const imm = immPages < 0 ? immPages + (1 << 21) : immPages;
  const immlo = imm & 3;
  const immhi = (imm >>> 2) & 0x7ffff;
  return (0x90000000 | (immlo << 29) | (immhi << 5) | rd) >>> 0;
}

function encodeAdd(rd, rn, imm) {
  return (0x91000000 | (imm << 10) | (rn << 5) | rd) >>> 0;
}

function encodeMovz(rd, value) {
  const hw = value > 0xffff ? 1 : 0;
  const imm16 = hw === 0 ? value : value >>> 16;
  return (0x52800000 | (hw << 21) | (imm16 << 5) | rd) >>> 0;
}

function encodeStrW(rt, rn, offset) {
  return (0xb9000000 | ((offset / 4) << 10) | (rn << 5) | rt) >>> 0;
}

function elfWith(code, stringAddr, stringText) {
  const execVaddr = 0x40000000;
  const execOff = 0x1000;
  const buf = Buffer.alloc(0x3000);
  buf.write('\u007fELF', 0, 'latin1');
  buf[4] = 2;
  buf.writeBigUInt64LE(64n, 32);
  buf.writeUInt16LE(56, 54);
  buf.writeUInt16LE(2, 56);
  const ph = 64;
  buf.writeUInt32LE(1, ph);
  buf.writeUInt32LE(5, ph + 4);
  buf.writeBigUInt64LE(BigInt(execOff), ph + 8);
  buf.writeBigUInt64LE(BigInt(execVaddr), ph + 16);
  buf.writeBigUInt64LE(BigInt(code.length), ph + 32);
  buf.writeBigUInt64LE(BigInt(code.length), ph + 40);
  const ro = ph + 56;
  buf.writeUInt32LE(1, ro);
  buf.writeUInt32LE(4, ro + 4);
  buf.writeBigUInt64LE(BigInt(stringAddr), ro + 8);
  buf.writeBigUInt64LE(BigInt(stringAddr), ro + 16);
  buf.writeBigUInt64LE(0x100n, ro + 32);
  buf.writeBigUInt64LE(0x100n, ro + 40);
  code.copy(buf, execOff);
  buf.write(stringText, stringAddr, 'latin1');
  return buf;
}

test('movk assembles a 32-bit round count and str records a byte offset', () => {
  const regs = new Map();
  assert.equal(applyMovImm(regs, encodeMovz(0, 0x27c0)), true);
  assert.equal(applyMovImm(regs, (0x72a00000 | (1 << 21) | (9 << 5) | 0) >>> 0), true);
  assert.equal(regs.get(0), 600000);
  assert.deepEqual(decodeStrW(encodeStrW(10, 8, 24)), { rn: 8, rt: 10, offset: 24 });
});

test('a stored 262144 next to KDF_ROUNDS is kept, and the panic string length is not', () => {
  const stringAddr = 0x2000;
  const pc = 0x40000000;
  const words = [
    encodeAdrp(1, pc, stringAddr),
    encodeAdd(1, 1, stringAddr & 0xfff),
    encodeMovz(1, 'KDF_ROUNDS'.length),
    encodeStrW(1, 2, 8),
    encodeMovz(10, 262144),
    encodeStrW(10, 8, 24),
  ];
  const code = Buffer.alloc(words.length * 4);
  words.forEach((w, i) => code.writeUInt32LE(w, i * 4));
  const hits = findKdfStores(elfWith(code, stringAddr, 'KDF_ROUNDS\0'));
  assert.deepEqual(hits.map((h) => [h.value, h.offset]), [[262144, 24]]);
});
