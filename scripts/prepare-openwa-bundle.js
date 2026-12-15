// Stages the OpenWA gateway sidecar for Electron packaging.
// Usage: node scripts/prepare-openwa-bundle.js
// Run AFTER `node scripts/fetch-openwa.js` and BEFORE `electron-forge make`.
//
// @electron/packager copies `extraResource` entries by basename only (no
// {from,to} remapping), so the sidecar is staged into ONE directory whose
// basename is preserved in the installer:
//
//   openwa/dist              -> openwa-bundle/dist            (NestJS API)
//   openwa/package.json      -> openwa-bundle/package.json
//   openwa/node_modules      -> openwa-bundle/node_modules   (prod deps, native
//                              SQLite included; resolved from dist via Node's
//                              normal upward lookup)
//   openwa/dashboard/dist    -> openwa-bundle/dashboard/dist (bundled SPA,
//                              served by the API on the same port)
//   openwa/.chrome           -> openwa-bundle/.chrome        (OPT-IN Chromium;
//                              only staged when OPENWA_BUNDLE_CHROME=1. The
//                              default baileys engine needs no browser.)
//
// forge.config.js packs ./openwa-bundle -> resources/openwa-bundle, which is
// what electron/main.js launches as the sidecar. Skips gracefully when the
// gateway was never fetched (the exe then uses an external gateway URL).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'openwa');
const DEST = path.join(ROOT, 'openwa-bundle');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    console.warn(`[openwa-bundle] Missing ${path.relative(ROOT, src)} — skipping.`);
    return false;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true });
  console.log(`[openwa-bundle] Copied ${path.relative(ROOT, src)} -> ${path.relative(ROOT, dest)}`);
  return true;
}

function main() {
  if (!fs.existsSync(path.join(SRC, 'dist', 'main.js'))) {
    console.warn('[openwa-bundle] openwa/dist/main.js not found — skipping (run `npm run openwa:fetch` first).');
    console.warn('[openwa-bundle] The exe will still build; it will use an external gateway URL.');
    return;
  }

  copyDir(path.join(SRC, 'dist'), path.join(DEST, 'dist'));
  fs.copyFileSync(path.join(SRC, 'package.json'), path.join(DEST, 'package.json'));
  console.log('[openwa-bundle] Copied openwa/package.json -> openwa-bundle/package.json');
  copyDir(path.join(SRC, 'node_modules'), path.join(DEST, 'node_modules'));

  // Drop OpenWA's standalone web dashboard (Quart provides the UI and sets SERVE_DASHBOARD=false)
  const staleDashboard = path.join(DEST, 'dashboard');
  if (fs.existsSync(staleDashboard)) {
    fs.rmSync(staleDashboard, { recursive: true, force: true });
    console.log('[openwa-bundle] Removed unused OpenWA dashboard SPA (SERVE_DASHBOARD=false).');
  }

  // Chromium is OPT-IN. The default engine is baileys (browser-free WebSocket),
  // so the bundled browser (~408 MB unpacked) is dead weight in the installer.
  // Only stage it when a build explicitly opts into whatsapp-web.js:
  //     $env:OPENWA_BUNDLE_CHROME='1'; npm run desktop:make:win
  if (process.env.OPENWA_BUNDLE_CHROME === '1') {
    copyDir(path.join(SRC, '.chrome'), path.join(DEST, '.chrome'));

    // Keep the bundle lean: puppeteer re-downloads browsers on later installs,
    // so stale versions pile up in the cache. Ship only the exact Chromium the
    // bundled puppeteer revision launches.
    pruneChromeCache(path.join(SRC, '.chrome'));
    pruneChromeCache(path.join(DEST, '.chrome'));
  } else {
    // A previous run may have staged Chromium; remove it so it never leaks back
    // into the installer now that the baileys engine is the default.
    const staleChrome = path.join(DEST, '.chrome');
    if (fs.existsSync(staleChrome)) {
      fs.rmSync(staleChrome, { recursive: true, force: true });
      console.log('[openwa-bundle] Removed stale Chromium staged by a previous run.');
    }
    console.log('[openwa-bundle] Skipping Chromium (.chrome) — baileys is the default engine. Set OPENWA_BUNDLE_CHROME=1 to bundle it for whatsapp-web.js.');
  }

  // Drop runtime-irrelevant files from staged dist & node_modules (tests, sourcemaps,
  // typings, docs, unused cross-platform natives). The source tree is left untouched.
  pruneStagedDist(path.join(DEST, 'dist'));
  prunePlatformAndDevBloat(path.join(DEST, 'node_modules'));
  pruneStagedJunk(path.join(DEST, 'node_modules'));

  // Ensure navigation patch is applied in the staged distribution bundle
  try {
    const { patchClientFile } = require('./patch-wwebjs-navigation');
    patchClientFile(path.join(DEST, 'node_modules', 'whatsapp-web.js', 'src', 'Client.js'));
  } catch (err) {
    console.warn('[openwa-bundle] Navigation patch check warning:', err.message);
  }

  console.log('[openwa-bundle] Ready for `electron-forge make`.');
}

// Directories and file types never required at runtime (node-prune parity).
// Applied to the STAGING copy only — the source tree stays pristine.
const JUNK_DIRS = new Set([
  '__tests__', '__test__', 'test', 'tests', 'testing', 'test-utils',
  'docs', 'doc', 'examples', 'example', 'demo', 'demos', 'sample', 'samples',
  '.github', '.vscode', '.idea', 'coverage', '.nyc_output', 'benchmark', 'benchmarks',
]);
const JUNK_FILE_RES = [
  /\.map$/i,
  /\.d\.(ts|mts|cts)$/i,
  /\.tsbuildinfo$/i,
  /\.eslintrc(\..*)?$/i,
  /\.jshintrc$/i,
  /\.flowconfig$/i,
  /^(README|CHANGELOG|HISTORY|CONTRIBUTING)(\.md)?$/i,
];

function pruneStagedDist(distDir) {
  if (!fs.existsSync(distDir)) return;
  let removed = 0;
  const stack = [distDir];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (/\.(map|d\.ts|d\.mts|d\.cts)$/i.test(entry.name) || /\.(spec|test)\.js$/i.test(entry.name)) {
        try {
          fs.rmSync(full, { force: true });
          removed++;
        } catch { /* ignore */ }
      }
    }
  }
  console.log(`[openwa-bundle] Pruned ${removed} map/typing/test files from staged dist.`);
}

function prunePlatformAndDevBloat(nmDir) {
  if (!fs.existsSync(nmDir)) return;
  const targetTag = `${process.platform}-${process.arch}`;

  // 1. Remove dev-only packages that leak into transitive trees (not needed at runtime)
  for (const rel of ['typescript', '@types']) {
    const p = path.join(nmDir, rel);
    if (fs.existsSync(p)) {
      fs.rmSync(p, { recursive: true, force: true });
      console.log(`[openwa-bundle] Pruned dev-only package ${rel}`);
    }
  }

  // 2. Remove sharp WASM fallback when native host sharp binary is present
  const sharpNative = path.join(nmDir, '@img', `sharp-${targetTag}`);
  const sharpWasm = path.join(nmDir, '@img', 'sharp-wasm32');
  if (fs.existsSync(sharpNative) && fs.existsSync(sharpWasm)) {
    fs.rmSync(sharpWasm, { recursive: true, force: true });
    console.log('[openwa-bundle] Pruned unused @img/sharp-wasm32 (native binary present)');
  }

  // 3. Prune better-sqlite3 C source (deps/, src/) and foreign OS/arch prebuilds
  const bsqlDir = path.join(nmDir, 'better-sqlite3');
  if (fs.existsSync(bsqlDir)) {
    for (const sub of ['deps', 'src', 'binding.gyp']) {
      const p = path.join(bsqlDir, sub);
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    }
    const prebuildsDir = path.join(bsqlDir, 'prebuilds');
    if (fs.existsSync(prebuildsDir)) {
      const keepName = `${targetTag}.node`;
      const hasTarget = fs.existsSync(path.join(prebuildsDir, keepName));
      if (hasTarget) {
        let dropped = 0;
        for (const entry of fs.readdirSync(prebuildsDir)) {
          if (entry !== keepName) {
            fs.rmSync(path.join(prebuildsDir, entry), { recursive: true, force: true });
            dropped++;
          }
        }
        console.log(`[openwa-bundle] Pruned ${dropped} foreign better-sqlite3 prebuilds (kept ${keepName})`);
      }
    }
  }
}

function pruneStagedJunk(rootDir) {
  if (!fs.existsSync(rootDir)) return;
  let removedFiles = 0;
  let removedDirs = 0;
  const stack = [rootDir];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (JUNK_DIRS.has(entry.name)) {
          fs.rmSync(full, { recursive: true, force: true });
          removedDirs++;
        } else {
          stack.push(full);
        }
      } else if (JUNK_FILE_RES.some((re) => re.test(entry.name))) {
        try {
          fs.rmSync(full, { force: true });
          removedFiles++;
        } catch { /* locked file — keep it */ }
      }
    }
  }
  console.log(`[openwa-bundle] Pruned ${removedDirs} junk dirs + ${removedFiles} junk files from staged modules.`);
}

// Drop every cached browser except the full-Chrome build pinned by the
// bundled puppeteer-core revision, plus download (.zip) leftovers.
function pruneChromeCache(chromeDir) {
  if (!fs.existsSync(chromeDir)) return;
  let pinned = null;
  try {
    const revPath = path.join(SRC, 'node_modules', 'puppeteer-core', 'lib', 'cjs', 'puppeteer', 'revisions.js');
    const revs = require(revPath).PUPPETEER_REVISIONS || {};
    pinned = revs.chrome || null;
  } catch { /* unknown revision — keep everything rather than guess */ }
  if (!pinned) return;
  console.log(`[openwa-bundle] Pinning Chromium to puppeteer revision ${pinned}...`);
  for (const kind of fs.readdirSync(chromeDir)) {
    const kindDir = path.join(chromeDir, kind);
    if (!fs.statSync(kindDir).isDirectory()) {
      fs.rmSync(kindDir, { force: true });
      continue;
    }
    if (kind === 'chrome') {
      for (const entry of fs.readdirSync(kindDir)) {
        const full = path.join(kindDir, entry);
        if (entry.endsWith('.zip') || !entry.includes(pinned)) {
          console.log(`[openwa-bundle] Dropping ${path.relative(ROOT, full)}...`);
          fs.rmSync(full, { recursive: true, force: true });
        }
      }
    } else {
      // chrome-headless-shell / firefox / etc. — the bundled engine needs full Chrome.
      console.log(`[openwa-bundle] Dropping unused browser ${path.relative(ROOT, kindDir)}...`);
      fs.rmSync(kindDir, { recursive: true, force: true });
    }
  }
  // NOTE: ship ALL Chrome locales. Headless Chrome crashes at page startup when
  // the system UI locale's .pak is missing (observed as a WhatsApp "Execution
  // context was destroyed" session failure), so locales must never be pruned.
}

try {
  main();
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
