import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

// Write crisp SVG favicon
const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#090D16"/>
    </linearGradient>
    <linearGradient id="plate" x1="100" y1="130" x2="412" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#3B82F6"/>
      <stop offset="100%" stop-color="#2563EB"/>
    </linearGradient>
    <linearGradient id="bar" x1="64" y1="256" x2="448" y2="256" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E2E8F0"/>
      <stop offset="50%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#CBD5E1"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <rect x="20" y="20" width="472" height="472" rx="98" stroke="#1E293B" stroke-width="4"/>
  <!-- Barbell sleeve & shaft -->
  <rect x="72" y="244" width="368" height="24" rx="12" fill="url(#bar)"/>
  <!-- Outer calibrated plates -->
  <rect x="98" y="176" width="28" height="160" rx="10" fill="#60A5FA"/>
  <rect x="386" y="176" width="28" height="160" rx="10" fill="#60A5FA"/>
  <!-- Inner heavy competition plates -->
  <rect x="136" y="140" width="38" height="232" rx="12" fill="url(#plate)"/>
  <rect x="338" y="140" width="38" height="232" rx="12" fill="url(#plate)"/>
  <!-- Collars -->
  <rect x="68" y="232" width="20" height="48" rx="6" fill="#94A3B8"/>
  <rect x="424" y="232" width="20" height="48" rx="6" fill="#94A3B8"/>
  <!-- Center knurl indicator accent -->
  <rect x="242" y="244" width="28" height="24" rx="4" fill="#F59E0B"/>
</svg>`;

fs.writeFileSync(path.join(publicDir, 'favicon.svg'), svgIcon, 'utf8');

// Pure JS supersampled PNG encoder for crisp PWA icons
function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, rad) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
  const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= rad * rad;
}

function samplePixel(nx, ny, maskable) {
  // nx, ny in [0, 512]
  if (!maskable && !insideRoundedRect(nx, ny, 0, 0, 512, 512, 112)) {
    return [0, 0, 0, 0];
  }

  // Background subtle gradient
  const t = (nx + ny) / 1024;
  let r = Math.round(17 * (1 - t) + 9 * t);
  let g = Math.round(24 * (1 - t) + 13 * t);
  let b = Math.round(39 * (1 - t) + 22 * t);

  // Scale inner artwork slightly smaller for maskable safe area (80%)
  const scale = maskable ? 0.8 : 1.0;
  const sx = (nx - 256) / scale + 256;
  const sy = (ny - 256) / scale + 256;

  // Inner border ring (non-maskable)
  if (!maskable) {
    const outer = insideRoundedRect(nx, ny, 18, 18, 476, 476, 98);
    const inner = insideRoundedRect(nx, ny, 22, 22, 468, 468, 95);
    if (outer && !inner) {
      return [30, 41, 59, 255];
    }
  }

  // Barbell shaft
  if (insideRoundedRect(sx, sy, 72, 244, 368, 24, 10)) {
    r = 232;
    g = 238;
    b = 246;
  }

  // Center knurl amber accent
  if (insideRoundedRect(sx, sy, 242, 244, 28, 24, 4)) {
    r = 245;
    g = 158;
    b = 11;
  }

  // Collars
  if (
    insideRoundedRect(sx, sy, 68, 232, 20, 48, 6) ||
    insideRoundedRect(sx, sy, 424, 232, 20, 48, 6)
  ) {
    r = 148;
    g = 163;
    b = 184;
  }

  // Outer plates
  if (
    insideRoundedRect(sx, sy, 98, 176, 28, 160, 10) ||
    insideRoundedRect(sx, sy, 386, 176, 28, 160, 10)
  ) {
    r = 96;
    g = 165;
    b = 250;
  }

  // Inner heavy competition plates
  if (
    insideRoundedRect(sx, sy, 136, 140, 38, 232, 12) ||
    insideRoundedRect(sx, sy, 338, 140, 38, 232, 12)
  ) {
    const py = (sy - 140) / 232;
    r = Math.round(59 * (1 - py) + 37 * py);
    g = Math.round(130 * (1 - py) + 99 * py);
    b = Math.round(246 * (1 - py) + 235 * py);
  }

  return [r, g, b, 255];
}

function renderPng(size, maskable, filename) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const samples = [0.25, 0.75];
  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    raw[rowOffset] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      let ar = 0,
        ag = 0,
        ab = 0,
        aa = 0;
      for (const ox of samples) {
        for (const oy of samples) {
          const nx = ((x + ox) / size) * 512;
          const ny = ((y + oy) / size) * 512;
          const [pr, pg, pb, pa] = samplePixel(nx, ny, maskable);
          ar += pr;
          ag += pg;
          ab += pb;
          aa += pa;
        }
      }
      const idx = rowOffset + 1 + x * 4;
      raw[idx] = Math.round(ar / 4);
      raw[idx + 1] = Math.round(ag / 4);
      raw[idx + 2] = Math.round(ab / 4);
      raw[idx + 3] = Math.round(aa / 4);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(publicDir, filename), png);
}

renderPng(192, false, 'pwa-192x192.png');
renderPng(512, false, 'pwa-512x512.png');
renderPng(512, true, 'pwa-maskable-512x512.png');
renderPng(180, true, 'apple-touch-icon.png');
console.log('Generated PWA icons successfully.');
