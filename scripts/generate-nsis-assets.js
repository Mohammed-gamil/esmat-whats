/**
 * Pure Node.js generator for valid 24-bit uncompressed BMP assets used by NSIS.
 * Zero external dependencies.
 *
 * Outputs:
 *   - build/installerSidebar.bmp  (164x314)
 *   - build/installerHeader.bmp   (150x57)
 */
const fs = require('fs');
const path = require('path');

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function createCanvas(width, height, bgHex) {
  const buf = Buffer.alloc(width * height * 3);
  const [r, g, b] = hexToRgb(bgHex);
  for (let i = 0; i < width * height; i++) {
    buf[i * 3] = r;
    buf[i * 3 + 1] = g;
    buf[i * 3 + 2] = b;
  }

  const setPixel = (x, y, rgb) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (xi < 0 || xi >= width || yi < 0 || yi >= height) return;
    const idx = (yi * width + xi) * 3;
    buf[idx] = rgb[0];
    buf[idx + 1] = rgb[1];
    buf[idx + 2] = rgb[2];
  };

  const fillRect = (x, y, w, h, hex) => {
    const rgb = hexToRgb(hex);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        setPixel(x + dx, y + dy, rgb);
      }
    }
  };

  const fillRoundedRect = (x, y, w, h, radius, hex) => {
    const rgb = hexToRgb(hex);
    const r = Math.max(0, Math.min(radius, Math.floor(Math.min(w, h) / 2)));
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = dx < r ? r - dx : dx >= w - r ? dx - (w - r - 1) : 0;
        const cy = dy < r ? r - dy : dy >= h - r ? dy - (h - r - 1) : 0;
        if (cx * cx + cy * cy <= r * r) {
          setPixel(x + dx, y + dy, rgb);
        }
      }
    }
  };

  const toBmpBuffer = () => {
    const rowStride = Math.ceil((width * 3) / 4) * 4;
    const pixelDataSize = rowStride * height;
    const headerSize = 54;
    const fileSize = headerSize + pixelDataSize;
    const out = Buffer.alloc(fileSize);

    // BITMAPFILEHEADER (14 bytes)
    out.write('BM', 0, 'ascii');
    out.writeUInt32LE(fileSize, 2);
    out.writeUInt32LE(0, 6);
    out.writeUInt32LE(headerSize, 10);

    // BITMAPINFOHEADER (40 bytes)
    out.writeUInt32LE(40, 14);
    out.writeInt32LE(width, 18);
    out.writeInt32LE(height, 22); // Positive height = bottom-up BGR rows
    out.writeUInt16LE(1, 26); // Planes
    out.writeUInt16LE(24, 28); // 24-bit BGR
    out.writeUInt32LE(0, 30); // BI_RGB (uncompressed)
    out.writeUInt32LE(pixelDataSize, 34);
    out.writeInt32LE(2835, 38); // ~72 DPI
    out.writeInt32LE(2835, 42);
    out.writeUInt32LE(0, 46);
    out.writeUInt32LE(0, 50);

    for (let y = 0; y < height; y++) {
      const dstRowOffset = headerSize + (height - 1 - y) * rowStride;
      for (let x = 0; x < width; x++) {
        const srcIdx = (y * width + x) * 3;
        const dstIdx = dstRowOffset + x * 3;
        out[dstIdx] = buf[srcIdx + 2]; // B
        out[dstIdx + 1] = buf[srcIdx + 1]; // G
        out[dstIdx + 2] = buf[srcIdx]; // R
      }
    }
    return out;
  };

  return { fillRect, fillRoundedRect, toBmpBuffer };
}

function drawQuartEmblem(canvas, ox, oy, cell, gap, darkHex, accentHex, subtleHex) {
  // 4x4 geometric pixel-grid mark inspired by Quart UI
  const grid = [
    [1, 1, 0, 2],
    [1, 0, 3, 1],
    [0, 3, 0, 1],
    [1, 1, 1, 2],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = grid[r][c];
      if (v === 0) continue;
      const color = v === 2 ? accentHex : v === 3 ? subtleHex : darkHex;
      canvas.fillRoundedRect(
        ox + c * (cell + gap),
        oy + r * (cell + gap),
        cell,
        cell,
        Math.max(1, Math.floor(cell / 5)),
        color
      );
    }
  }
}

function generateSidebar() {
  const w = 164;
  const h = 314;
  const c = createCanvas(w, h, '#EDEAE3'); // Warm Alabaster rail

  // Subtle right divider line
  c.fillRect(w - 1, 0, 1, h, '#D8D4CA');

  // Top dark matte charcoal architectural block
  c.fillRect(0, 0, w - 1, 106, '#141413');
  // Royal blue top accent bar
  c.fillRect(0, 0, w - 1, 4, '#1D63FF');

  // Crisp emblem inside dark hero block
  drawQuartEmblem(c, 58, 28, 10, 2, '#F7F6F2', '#1D63FF', '#3A3A36');

  // Decorative architectural bars representing outreach steps (calm warm aesthetic)
  c.fillRoundedRect(18, 130, 62, 6, 3, '#141413');
  c.fillRoundedRect(18, 144, 118, 4, 2, '#CFCBC0');
  c.fillRoundedRect(18, 154, 96, 4, 2, '#CFCBC0');

  // Minimal 3-step visual timeline cards
  const stepY = [184, 222, 260];
  const stepAccent = ['#1D63FF', '#141413', '#1FAF5A'];
  stepY.forEach((y, idx) => {
    c.fillRoundedRect(18, y, 126, 28, 6, '#FFFFFF');
    c.fillRect(18, y + 6, 3, 16, stepAccent[idx]);
    c.fillRoundedRect(29, y + 8, 42 + (idx % 2) * 18, 4, 2, '#141413');
    c.fillRoundedRect(29, y + 16, 78 - idx * 8, 3, 1, '#CFCBC0');
  });

  // Subtle bottom blue pixel signature
  c.fillRect(18, h - 18, 6, 6, '#1D63FF');
  c.fillRect(26, h - 18, 6, 6, '#141413');
  c.fillRect(34, h - 18, 6, 6, '#CFCBC0');

  return c.toBmpBuffer();
}

function generateHeader() {
  const w = 150;
  const h = 57;
  const c = createCanvas(w, h, '#EDEAE3');

  // Subtle bottom border
  c.fillRect(0, h - 1, w, 1, '#D8D4CA');
  // Small right-side emblem
  c.fillRoundedRect(98, 9, 40, 40, 8, '#141413');
  drawQuartEmblem(c, 106, 17, 5, 1, '#F7F6F2', '#1D63FF', '#3A3A36');

  // Subtle decorative horizontal accent bars
  c.fillRect(w - 6, 0, 6, h - 1, '#1D63FF');
  return c.toBmpBuffer();
}

const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });

const sidebarPath = path.join(outDir, 'installerSidebar.bmp');
const headerPath = path.join(outDir, 'installerHeader.bmp');

fs.writeFileSync(sidebarPath, generateSidebar());
fs.writeFileSync(headerPath, generateHeader());

console.log('[nsis-assets] Generated', sidebarPath, 'and', headerPath);
