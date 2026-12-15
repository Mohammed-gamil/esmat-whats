// Prepares the Next.js standalone build for Electron packaging.
// Usage: node scripts/prepare-standalone.js
// Run AFTER `npm run build` and BEFORE `electron-forge make`.
//
// Next.js `output: 'standalone'` emits .next/standalone/server.js but does NOT
// copy static assets — the docs require copying them manually. This script does:
//   .next/static  -> .next/standalone/.next/static
//   public/       -> .next/standalone/public
//   prisma/       -> .next/standalone/prisma   (first-run SQLite init)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

function ensureDatabaseTemplate(prismaDir) {
  const dbPath = path.join(prismaDir, 'dev.db');
  if (fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0) return;

  const schemaPath = path.join(prismaDir, 'schema.prisma');
  const prismaCli = path.join(ROOT, 'node_modules', 'prisma', 'build', 'index.js');
  if (!fs.existsSync(schemaPath) || !fs.existsSync(prismaCli)) {
    throw new Error('[standalone] Cannot generate prisma/dev.db: schema or Prisma CLI is missing.');
  }

  const tempDbPath = path.join(os.tmpdir(), `wa-schema-template-${process.pid}-${Date.now()}.db`);
  try {
    execFileSync(
      process.execPath,
      [prismaCli, 'db', 'push', `--schema=${schemaPath}`, '--skip-generate'],
      {
        env: { ...process.env, DATABASE_URL: `file:${tempDbPath}` },
        stdio: 'pipe',
        timeout: 120000,
        windowsHide: true,
      }
    );
    fs.copyFileSync(tempDbPath, dbPath);
    console.log('[standalone] Generated database template from schema.prisma.');
  } catch (err) {
    const details = err.stderr ? String(err.stderr).trim() : err.message;
    throw new Error(`[standalone] Failed to generate database template: ${details}`);
  } finally {
    for (const suffix of ['', '-journal', '-shm', '-wal']) {
      try { fs.rmSync(`${tempDbPath}${suffix}`, { force: true }); } catch { /* ignore cleanup errors */ }
    }
  }
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    console.warn(`[standalone] Missing ${src} — skipping.`);
    return false;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true });
  console.log(`[standalone] Copied ${path.relative(ROOT, src)} -> ${path.relative(ROOT, dest)}`);
  return true;
}

function main() {
  const standaloneServer = path.join(ROOT, '.next', 'standalone', 'server.js');
  if (!fs.existsSync(standaloneServer)) {
    throw new Error(
      '[standalone] .next/standalone/server.js not found. ' +
      'Run `npm run build` first (requires next.config.ts `output: "standalone"`).'
    );
  }

  copyDir(path.join(ROOT, '.next', 'static'), path.join(ROOT, '.next', 'standalone', '.next', 'static'));
  copyDir(path.join(ROOT, 'public'), path.join(ROOT, '.next', 'standalone', 'public'));
  copyDir(path.join(ROOT, 'prisma'), path.join(ROOT, '.next', 'standalone', 'prisma'));
  ensureDatabaseTemplate(path.join(ROOT, '.next', 'standalone', 'prisma'));

  pruneForeignNativeBins();

  // Drop the huge standalone trace files Electron never needs (smaller exe).
  for (const f of ['server.js.nft.json', 'next-server.js.nft.json', 'next-minimal-server.js.nft.json']) {
    const p = path.join(ROOT, '.next', f);
    if (fs.existsSync(p)) fs.rmSync(p, { force: true });
  }

  console.log('[standalone] Ready for `electron-forge make`.');
}

// The Windows installer only ever runs Windows binaries, but the traced
// standalone tree ships a native bundle for every platform Next/Prisma knows
// about: five Prisma query engines (~92 MB) and sharp's Linux/Darwin libvips
// (~16 MB). Keep only the Windows engine + Windows sharp bundle.
function pruneForeignNativeBins() {
  const modules = path.join(ROOT, '.next', 'standalone', 'node_modules');

  // Prisma: keep *.node/*.dylib/*.so whose name contains "windows".
  const prismaClient = path.join(modules, '.prisma', 'client');
  if (fs.existsSync(prismaClient)) {
    let freed = 0;
    for (const entry of fs.readdirSync(prismaClient)) {
      if (!/\.(node|dylib|so)$/i.test(entry)) continue;
      if (/windows/i.test(entry)) continue;
      const full = path.join(prismaClient, entry);
      try {
        freed += fs.statSync(full).size;
        fs.rmSync(full, { force: true });
        console.log(`[standalone] Dropped non-Windows Prisma engine ${entry}`);
      } catch { /* locked — keep it */ }
    }
    if (freed) console.log(`[standalone] Freed ${(freed / 1048576).toFixed(1)} MB of foreign Prisma engines.`);
  }

  // sharp: keep @img/sharp-win32-* and @img/sharp-libvips-win32-* only.
  const imgDir = path.join(modules, '@img');
  if (fs.existsSync(imgDir)) {
    for (const entry of fs.readdirSync(imgDir)) {
      if (/-?(linux|darwin|freebsd|android)/i.test(entry)) {
        try {
          fs.rmSync(path.join(imgDir, entry), { recursive: true, force: true });
          console.log(`[standalone] Dropped non-Windows sharp bundle @img/${entry}`);
        } catch { /* locked — keep it */ }
      }
    }
  }
}

try {
  main();
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
