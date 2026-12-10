#!/usr/bin/env node
/* Build a Samsung Tizen TV ready-to-sign app directory & unsigned .wgt archive (pure Node ZIP). */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const appDir = path.join(root, 'app');
const platformDir = path.join(root, 'platforms', 'tizen');
const distDir = path.join(root, 'dist');
const includeAerials = process.argv.includes('--include-aerials');
const includeStills = process.argv.includes('--include-stills');

const configXml = fs.readFileSync(path.join(platformDir, 'config.xml'), 'utf8');
const verMatch = /<widget\b[^>]*\bversion="([^"]+)"/.exec(configXml);
const version = verMatch ? verMatch[1] : '1.0.0';

const stageDir = path.join(distDir, 'tizen');
const outWgt = path.join(distDir, `mtnview_${version}_tizen-unsigned.wgt`);

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

/* Exclude webOS-specific icons; bundle Aerials only when --include-stills or --include-aerials is passed. */
function isRuntimeSource(rel) {
  if (rel === '.DS_Store' || rel.endsWith('/.DS_Store')) return false;
  if (rel === 'icon-80.png' || rel === 'icon-130.png') return false;
  if (rel.startsWith('assets/aerials/')) {
    if (includeAerials) return true;
    if (includeStills) return /\.(?:jpe?g|png|webp|json)$/i.test(rel);
    return false;
  }
  return true;
}

/* Use a Map keyed by rel so platforms/tizen/ files (e.g. 512x512 icon.png) cleanly override app/ without ZIP duplicates. */
const fileMap = new Map();
function copyTree(srcDir, relBase = '') {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    const fullSrc = path.join(srcDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(fullSrc, rel);
    } else if (entry.isFile() && isRuntimeSource(rel)) {
      const fullDst = path.join(stageDir, rel);
      fs.mkdirSync(path.dirname(fullDst), { recursive: true });
      if (rel === 'index.html') {
        const html = fs.readFileSync(fullSrc, 'utf8').replace(
          '<!-- PLATFORM_SCRIPTS -->',
          '<script src="$WEBAPIS/webapis/webapis.js"></script>'
        );
        fs.writeFileSync(fullDst, html, 'utf8');
      } else {
        fs.copyFileSync(fullSrc, fullDst);
      }
      fileMap.set(rel, { rel, fullDst });
    }
  }
}

/* Merge shared app/ core (injecting $WEBAPIS script into index.html) and platforms/tizen/. */
copyTree(appDir);
copyTree(platformDir);

/* Minimal CRC-32 + standard ZIP writer (deflate for text/assets, store for already-compressed media). */
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { rel, fullDst } of entries) {
    const nameBuf = Buffer.from(rel.replace(/\\/g, '/'), 'utf8');
    const raw = fs.readFileSync(fullDst);
    const crc = crc32(raw);
    const shouldStore = /\.(?:mp4|png|jpg|jpeg|webp|woff2)$/i.test(rel);
    const data = shouldStore ? raw : zlib.deflateRawSync(raw, { level: 9 });
    const method = shouldStore ? 0 : 8;

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6);
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(data.length, 18);
    localHdr.writeUInt32LE(raw.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, data);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(data.length, 20);
    centralHdr.writeUInt32LE(raw.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const zipBuf = buildZip(Array.from(fileMap.values()));
fs.writeFileSync(outWgt, zipBuf);

const sizeKb = Math.round(zipBuf.length / 1024);
console.log(`Built Samsung Tizen app dir: ${stageDir}`);
console.log(`Built Samsung Tizen unsigned package: ${outWgt} (${sizeKb} KB)`);
if (zipBuf.length > 150 * 1024 * 1024) {
  console.warn('Warning: .wgt exceeds 150 MB and may fail to install on Samsung TVs with limited app flash. Consider --include-stills or LAN URLs in manifest.json.');
}
