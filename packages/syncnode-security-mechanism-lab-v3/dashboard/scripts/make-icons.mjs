/** Minimal solid PNG icons (no native deps). */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function png(size, rgb = [11, 18, 32]) {
  const [r, g, b] = rgb;
  const row = Buffer.alloc(1 + size * 3);
  for (let x = 0; x < size; x += 1) {
    const i = 1 + x * 3;
    row[i] = r;
    row[i + 1] = g;
    row[i + 2] = b;
  }
  // accent pixel block
  for (let y = Math.floor(size * 0.3); y < Math.floor(size * 0.7); y += 1) {
    /* filled below */
  }
  const raw = Buffer.alloc((1 + size * 3) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (1 + size * 3)] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = y * (1 + size * 3) + 1 + x * 3;
      const inAccent = x > size * 0.28 && x < size * 0.72 && y > size * 0.28 && y < size * 0.72;
      raw[i] = inAccent ? 91 : r;
      raw[i + 1] = inAccent ? 141 : g;
      raw[i + 2] = inAccent ? 239 : b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
writeFileSync(join(dir, 'pwa-192.png'), png(192));
writeFileSync(join(dir, 'pwa-512.png'), png(512));
writeFileSync(join(dir, 'apple-touch-icon.png'), png(180));
console.log('icons written');
