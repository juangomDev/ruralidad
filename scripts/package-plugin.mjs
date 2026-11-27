#!/usr/bin/env node
/**
 * Empaquetador ZIP multiplataforma en Node puro (sin binarios externos)
 * con rutas POSIX (`/`) compatibles con WordPress en servidores Linux y Windows.
 * Genera: `ruralidad/dist/ruralidad-solicitud.zip`.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pluginSourceDir = path.join(rootDir, 'plugin', 'ruralidad-solicitud');
const outDir = path.join(rootDir, 'dist');
const outZipPath = path.join(outDir, 'ruralidad-solicitud.zip');
const bundlePath = path.join(pluginSourceDir, 'assets', 'ruralidad-solicitud.js');

if (!fs.existsSync(bundlePath)) {
  console.error('❌ No se encontró el bundle compilado en plugin/ruralidad-solicitud/assets/ruralidad-solicitud.js');
  console.error('   Ejecute primero `npm run build:plugin`.');
  process.exit(1);
}

// Tabla CRC32 estándar IEEE 802.3
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, basePrefix) {
  const entries = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, item.name);
    const rel = `${basePrefix}/${item.name}`;
    if (item.isDirectory()) {
      entries.push(...collectFiles(abs, rel));
    } else if (item.isFile()) {
      entries.push({ abs, rel });
    }
  }
  return entries;
}

function toDosTimeDate(date) {
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, date.getFullYear()) - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

const files = collectFiles(pluginSourceDir, 'ruralidad-solicitud');
const localChunks = [];
const centralChunks = [];
let offset = 0;

for (const file of files) {
  const raw = fs.readFileSync(file.abs);
  const compressed = zlib.deflateRawSync(raw, { level: 9 });
  const stat = fs.statSync(file.abs);
  const { dosTime, dosDate } = toDosTimeDate(stat.mtime);
  const nameBuf = Buffer.from(file.rel, 'utf-8');
  const checksum = crc32(raw);

  // Local file header (30 bytes + name)
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4); // version needed
  localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
  localHeader.writeUInt16LE(8, 8); // DEFLATE
  localHeader.writeUInt16LE(dosTime, 10);
  localHeader.writeUInt16LE(dosDate, 12);
  localHeader.writeUInt32LE(checksum, 14);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(raw.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28);

  localChunks.push(localHeader, nameBuf, compressed);

  // Central directory header (46 bytes + name)
  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(0x0800, 8);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt16LE(dosTime, 12);
  centralHeader.writeUInt16LE(dosDate, 14);
  centralHeader.writeUInt32LE(checksum, 16);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(raw.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt16LE(0, 30);
  centralHeader.writeUInt16LE(0, 32);
  centralHeader.writeUInt16LE(0, 34);
  centralHeader.writeUInt16LE(0, 36);
  centralHeader.writeUInt32LE(0, 38);
  centralHeader.writeUInt32LE(offset, 42);

  centralChunks.push(centralHeader, nameBuf);
  offset += localHeader.length + nameBuf.length + compressed.length;
}

const centralDir = Buffer.concat(centralChunks);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(0, 4);
eocd.writeUInt16LE(0, 6);
eocd.writeUInt16LE(files.length, 8);
eocd.writeUInt16LE(files.length, 10);
eocd.writeUInt32LE(centralDir.length, 12);
eocd.writeUInt32LE(offset, 16);
eocd.writeUInt16LE(0, 20);

fs.mkdirSync(outDir, { recursive: true });
const finalZip = Buffer.concat([...localChunks, centralDir, eocd]);
fs.writeFileSync(outZipPath, finalZip);

console.log(`✅ Plugin WordPress empaquetado (${files.length} archivos, ${(finalZip.length / 1024).toFixed(1)} KB):`);
console.log(`   ${outZipPath}`);
