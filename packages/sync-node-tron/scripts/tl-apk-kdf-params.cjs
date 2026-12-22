const fs = require('fs');
const { parseZipEntries, readEntryData } = require('./tl-apk-static-analyze.cjs');

const DEFAULT_SO = 'lib/arm64-v8a/libtcx.so';
const WINDOW = 0x300;
const ROUND_VALUES = new Set([
  1024, 2048, 4096, 8192, 10000, 10240, 16384, 32768, 65536,
  131072, 262144, 524288, 600000, 1048576,
]);
const ANCHOR_RE = /KDF_ROUNDS|scrypt|pbkdf|hmac-sha256|tcx-crypto|kdfparams/i;

function decodeAdrp(insn, pc) {
  if (((insn & 0x9f000000) >>> 0) !== 0x90000000) return null;
  const rd = insn & 31;
  let imm = (((insn >>> 5) & 0x7ffff) << 2) | ((insn >>> 29) & 3);
  if (imm & (1 << 20)) imm -= 1 << 21;
  return { rd, page: (pc & ~0xfff) + imm * 4096 };
}

function decodeAdd64(insn) {
  if (((insn & 0xff000000) >>> 0) !== 0x91000000) return null;
  const shift = (insn >>> 22) & 3;
  if (shift > 1) return null;
  const imm12 = (insn >>> 10) & 0xfff;
  return { rn: (insn >>> 5) & 31, rd: insn & 31, imm: shift === 1 ? imm12 << 12 : imm12 };
}

function applyMovImm(regs, insn) {
  const op = (insn & 0xff800000) >>> 0;
  const movz = op === 0x52800000 || op === 0xd2800000;
  const movk = op === 0x72800000 || op === 0xf2800000;
  if (!movz && !movk) return false;
  const rd = insn & 31;
  const hw = (insn >>> 21) & 3;
  const imm16 = (insn >>> 5) & 0xffff;
  const shift = hw * 16;
  const piece = (imm16 << shift) >>> 0;
  if (movz) regs.set(rd, piece);
  else {
    const mask = (0xffff << shift) >>> 0;
    regs.set(rd, (((regs.get(rd) || 0) & (~mask >>> 0)) | piece) >>> 0);
  }
  return true;
}

function decodeStrW(insn) {
  if ((insn >>> 22) !== 0x2e4) return null;
  return { rn: (insn >>> 5) & 31, rt: insn & 31, offset: ((insn >>> 10) & 0xfff) * 4 };
}

function loadSegments(elf) {
  if (elf.toString('latin1', 0, 4) !== '\u007fELF' || elf[4] !== 2) throw new Error('not an ELF64');
  const phoff = Number(elf.readBigUInt64LE(32));
  const phentsize = elf.readUInt16LE(54);
  const phnum = elf.readUInt16LE(56);
  const loads = [];
  for (let i = 0; i < phnum; i++) {
    const o = phoff + i * phentsize;
    const type = elf.readUInt32LE(o);
    if (type !== 1) continue;
    loads.push({
      flags: elf.readUInt32LE(o + 4),
      offset: Number(elf.readBigUInt64LE(o + 8)),
      vaddr: Number(elf.readBigUInt64LE(o + 16)),
      filesz: Number(elf.readBigUInt64LE(o + 32)),
    });
  }
  const exec = loads.find((ph) => ph.flags & 1);
  if (!exec) throw new Error('no executable segment');
  return { loads, exec };
}

function vaToOff(loads, va) {
  for (const ph of loads) {
    if (va >= ph.vaddr && va < ph.vaddr + ph.filesz) return ph.offset + (va - ph.vaddr);
  }
  return null;
}

function cString(elf, off) {
  const end = elf.indexOf(0, off);
  return elf.toString('latin1', off, end < 0 ? off : Math.min(end, off + 80));
}

function nearestAnchor(elf, exec, loads, pc) {
  let best = null;
  const start = exec.offset + Math.max(0, (pc - WINDOW) - exec.vaddr);
  const stop = exec.offset + Math.min(exec.filesz - 4, (pc + WINDOW) - exec.vaddr);
  for (let off = start; off <= stop; off += 4) {
    const at = exec.vaddr + (off - exec.offset);
    const adr = decodeAdrp(elf.readUInt32LE(off), at);
    if (!adr) continue;
    for (let k = 1; k <= 6; k++) {
      const add = decodeAdd64(elf.readUInt32LE(off + k * 4));
      if (!add || add.rn !== adr.rd) continue;
      const strOff = vaToOff(loads, adr.page + add.imm);
      if (strOff == null) break;
      const text = cString(elf, strOff);
      if (!ANCHOR_RE.test(text)) break;
      const dist = Math.abs(at - pc);
      if (!best || dist < best.dist) best = { dist, text: text.replace(/[^\x20-\x7e]/g, '') };
      break;
    }
  }
  return best;
}

function findKdfStores(elf) {
  const { loads, exec } = loadSegments(elf);
  const textEnd = exec.offset + exec.filesz;
  const regs = new Map();
  const stores = [];
  for (let off = exec.offset; off + 4 <= textEnd; off += 4) {
    const insn = elf.readUInt32LE(off);
    if (applyMovImm(regs, insn)) continue;
    const st = decodeStrW(insn);
    if (!st || !ROUND_VALUES.has(regs.get(st.rt))) continue;
    const pc = exec.vaddr + (off - exec.offset);
    const anchor = nearestAnchor(elf, exec, loads, pc);
    if (!anchor) continue;
    stores.push({ pc, value: regs.get(st.rt), offset: st.offset, anchor: anchor.text, anchorDist: anchor.dist });
  }
  return stores;
}

function markers(elf) {
  return {
    scrypt010: elf.includes(Buffer.from('scrypt-0.10.0')),
    argon2: elf.includes(Buffer.from('argon2')),
    kdfRounds: elf.includes(Buffer.from('KDF_ROUNDS')),
  };
}

function summarizeKdf(elf) {
  const stores = findKdfStores(elf);
  const mark = markers(elf);
  const lines = [
    `markers  scrypt-0.10.0=${mark.scrypt010}  argon2=${mark.argon2}  KDF_ROUNDS=${mark.kdfRounds}`,
    `stored round immediates next to a KDF string: ${stores.length}`,
  ];
  for (const hit of stores) {
    lines.push(
      `  pc ${hit.pc.toString(16)}  value ${hit.value}  str offset ${hit.offset}  anchorDist ${hit.anchorDist}  ${hit.anchor.slice(0, 60)}`,
    );
  }
  return { stores, markers: mark, text: lines.join('\n') };
}

function loadSo(file, soEntry) {
  const buf = fs.readFileSync(file);
  if (buf.toString('latin1', 0, 4) === '\u007fELF') return buf;
  const entry = parseZipEntries(buf).find((e) => e.name === soEntry);
  if (!entry) throw new Error(`SO entry not found: ${soEntry}`);
  const out = readEntryData(buf, entry);
  if (!out.data) throw new Error(`${soEntry} skipped: ${out.skipped}`);
  return out.data;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const soFlag = args.indexOf('--so');
  const soEntry = soFlag >= 0 && args[soFlag + 1] ? args[soFlag + 1] : DEFAULT_SO;
  if (!file) {
    console.error(`Usage: node scripts/tl-apk-kdf-params.cjs <apk-or-so> [--so ${DEFAULT_SO}]`);
    process.exit(2);
  }
  if (!fs.existsSync(file)) {
    console.error(`not found: ${file}`);
    process.exit(2);
  }
  try {
    console.log(summarizeKdf(loadSo(file, soEntry)).text);
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
}

module.exports = {
  DEFAULT_SO,
  ROUND_VALUES,
  decodeAdrp,
  decodeAdd64,
  decodeStrW,
  applyMovImm,
  findKdfStores,
  summarizeKdf,
};
