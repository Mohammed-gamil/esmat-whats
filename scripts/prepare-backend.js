// Bundles the API server (esbuild) + UI (vite output) + lean Prisma SQLite runtime into .stage/backend.
// Drops prisma CLI (~142 MB), @prisma/engines (~112 MB), non-target engines, .tmp* DLLs, and WASM blobs;
// first-run SQLite schema init & additive migration run natively via Node's built-in `node:sqlite` (electron/schema-sync.js).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.stage', 'backend');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
execSync('node scripts/gen-routes.js', { cwd: ROOT, stdio: 'inherit' });

const serverOut = path.join(OUT, 'server.js');
require('esbuild').buildSync({
  entryPoints: [path.join(ROOT, 'src/server/index.ts')],
  outfile: serverOut,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: false,
  minify: true,
  external: ['@prisma/client', '.prisma/client'],
  alias: {
    'next/server': path.join(ROOT, 'src/server/next-shim.ts'),
    '@': path.join(ROOT, 'src'),
  },
  logLevel: 'info',
});

const serverSha256 = crypto.createHash('sha256').update(fs.readFileSync(serverOut)).digest('hex');
fs.writeFileSync(
  path.join(ROOT, 'electron', 'backend-integrity.json'),
  JSON.stringify({ serverSha256 }, null, 2) + '\n',
  'utf8'
);
console.log('[stage] backend integrity sha256:', serverSha256);

const copy = (s, d) => fs.existsSync(s) && fs.cpSync(s, d, { recursive: true });
copy(path.join(ROOT, 'dist-ui'), path.join(OUT, 'ui'));

// Copy only SQLite Prisma schema + pre-built DB template (skip postgres schema)
const prismaOut = path.join(OUT, 'prisma');
fs.mkdirSync(prismaOut, { recursive: true });
for (const fname of ['schema.prisma', 'dev.db', 'templates.json']) {
  const srcFile = path.join(ROOT, 'prisma', fname);
  if (fs.existsSync(srcFile)) fs.copyFileSync(srcFile, path.join(prismaOut, fname));
}

// Runtime modules that stay external: ONLY @prisma/client + generated .prisma client
const nm = path.join(OUT, 'node_modules');
for (const m of ['@prisma/client', '.prisma']) {
  copy(path.join(ROOT, 'node_modules', m), path.join(nm, m));
}

// Prune generated .prisma/client: strip stale .tmp* DLL locks, cross-OS engines, WASM/edge & typings
const targetPlatform = process.platform;
const prismaClientDir = path.join(nm, '.prisma', 'client');
if (fs.existsSync(prismaClientDir)) {
  for (const entry of fs.readdirSync(prismaClientDir)) {
    const full = path.join(prismaClientDir, entry);
    const dropTmp = /\.tmp\d*$/i.test(entry);
    const dropForeignEngine =
      /\.(node|dylib|so|dll)$/i.test(entry) &&
      ((targetPlatform === 'win32' && !/windows/i.test(entry)) ||
        (targetPlatform === 'darwin' && !/darwin/i.test(entry)) ||
        (targetPlatform === 'linux' && !/(debian|rhel|linux|musl)/i.test(entry)));
    const dropUnusedVariant =
      /^(edge|wasm|react-native|index-browser)/i.test(entry) ||
      /\.(d\.ts|d\.mts|d\.cts|map|wasm)$/i.test(entry);
    if (dropTmp || dropForeignEngine || dropUnusedVariant) {
      fs.rmSync(full, { recursive: true, force: true });
    }
  }
}

// Prune @prisma/client/runtime: strip multi-DB WASM query engines (~60 MB), edge/browser bundles & typings
const prismaRuntimeDir = path.join(nm, '@prisma', 'client', 'runtime');
if (fs.existsSync(prismaRuntimeDir)) {
  for (const entry of fs.readdirSync(prismaRuntimeDir)) {
    const full = path.join(prismaRuntimeDir, entry);
    if (
      /wasm/i.test(entry) ||
      /^(edge|react-native|data-proxy|index-browser|binary)/i.test(entry) ||
      /\.(d\.ts|d\.mts|d\.cts|map)$/i.test(entry)
    ) {
      fs.rmSync(full, { recursive: true, force: true });
    }
  }
}

// Strip remaining .d.ts / .map / README / CHANGELOG in @prisma/client
const walkPrune = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkPrune(full);
    else if (/\.(d\.ts|d\.mts|d\.cts|map)$/i.test(entry.name) || /^(README|CHANGELOG)\.md$/i.test(entry.name)) {
      fs.rmSync(full, { force: true });
    }
  }
};
walkPrune(path.join(nm, '@prisma', 'client'));

console.log('[stage] backend ready at', OUT);
