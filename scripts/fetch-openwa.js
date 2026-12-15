// Fetches + builds the OpenWA gateway so it can be bundled INSIDE the single exe.
// Usage: node scripts/fetch-openwa.js [--force]
// Skips gracefully when ./openwa/dist/main.js already exists (idempotent).
//
// Result: ./openwa/dist/main.js (+ package.json) which electron/main.js
// launches as a sidecar and forge.config.js packs as extraResource.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OPENWA_DIR = path.join(ROOT, 'openwa');
const ENTRY = path.join(OPENWA_DIR, 'dist', 'main.js');
const REPO = process.env.OPENWA_REPO || 'https://github.com/rmyndharis/OpenWA.git';

// Never download Puppeteer's standalone ~350MB Chromium unless explicitly opted in.
// The default OpenWA engine is baileys (browser-free WebSocket); when whatsapp-web.js
// is explicitly requested, Electron falls back to system Edge/Chrome or opted-in .chrome.
const CHROME_CACHE = path.join(OPENWA_DIR, '.chrome');
const INSTALL_ENV =
  process.env.OPENWA_BUNDLE_CHROME === '1'
    ? { PUPPETEER_CACHE_DIR: CHROME_CACHE }
    : {
        PUPPETEER_SKIP_DOWNLOAD: 'true',
        PUPPETEER_SKIP_CHROMIUM_DOWNLOAD: 'true',
        PUPPETEER_CACHE_DIR: CHROME_CACHE,
      };

function run(cmd, cwd, extraEnv = {}) {
  console.log(`$ ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ...extraEnv } });
}

async function main() {
  const force = process.argv.includes('--force');

  if (fs.existsSync(ENTRY) && !force) {
    console.log('[openwa] Already built at openwa/dist/main.js — skipping (use --force to rebuild).');
    return;
  }

  const pkgPath = path.join(OPENWA_DIR, 'package.json');
  if (!fs.existsSync(OPENWA_DIR) || !fs.existsSync(pkgPath)) {
    if (fs.existsSync(OPENWA_DIR)) {
      fs.rmSync(OPENWA_DIR, { recursive: true, force: true });
    }
    console.log(`[openwa] Cloning ${REPO} (shallow)...`);
    run(`git clone --depth 1 ${REPO} openwa`, ROOT);
  } else {
    console.log('[openwa] Directory exists — pulling latest...');
    try {
      run('git pull --ff-only', OPENWA_DIR);
    } catch {
      console.warn('[openwa] git pull failed (no remote?) — continuing with existing sources.');
    }
  }

  if (!fs.existsSync(pkgPath)) {
    throw new Error(`[openwa] No package.json in ${OPENWA_DIR} — is OPENWA_REPO correct?`);
  }

  console.log('[openwa] Installing production dependencies (this takes a few minutes)...');
  run('npm install --omit=dev --no-audit --no-fund', OPENWA_DIR, INSTALL_ENV);

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  // Prefer the full build (NestJS API + bundled dashboard SPA) when available;
  // fall back to the API-only build if the dashboard build fails.
  const hasDashboard = fs.existsSync(path.join(OPENWA_DIR, 'dashboard', 'package.json'));
  const buildTask = hasDashboard && pkg.scripts && pkg.scripts['build:all'] ? 'build:all'
    : pkg.scripts && pkg.scripts.build ? 'build' : null;
  if (buildTask) {
    console.log(`[openwa] Building gateway (npm run ${buildTask})...`);
    // Build needs devDependencies (typescript). Install full tree just for the build step.
    run('npm install --no-audit --no-fund', OPENWA_DIR, INSTALL_ENV);
    try {
      run(`npm run ${buildTask}`, OPENWA_DIR, INSTALL_ENV);
    } catch {
      if (buildTask === 'build:all' && pkg.scripts.build) {
        console.warn('[openwa] build:all failed — falling back to API-only `npm run build`...');
        run('npm run build', OPENWA_DIR, INSTALL_ENV);
      } else {
        throw new Error('[openwa] Gateway build failed.');
      }
    }
    console.log('[openwa] Pruning devDependencies for smaller packaging...');
    try {
      run('npm prune --omit=dev', OPENWA_DIR);
    } catch {
      console.warn('[openwa] npm prune failed — continuing (package will just be larger).');
    }
    try {
      run('node scripts/patch-wwebjs-navigation.js', ROOT);
    } catch (e) {
      console.warn('[openwa] Navigation patch failed — continuing:', e.message);
    }
  } else {
    console.log('[openwa] No build script — using sources as-is.');
  }

  // Rebuild native modules (better-sqlite3) for Electron's Node ABI.
  // The sidecar runs under Electron (ELECTRON_RUN_AS_NODE), whose module ABI
  // differs from plain Node — without this, bundled natives refuse to load.
  try {
    const electronPkgPath = path.join(ROOT, 'node_modules', 'electron', 'package.json');
    const rebuildCli = path.join(ROOT, 'node_modules', '@electron', 'rebuild', 'lib', 'cli.js');
    if (fs.existsSync(electronPkgPath) && fs.existsSync(rebuildCli)) {
      const electronVersion = JSON.parse(fs.readFileSync(electronPkgPath, 'utf8')).version;
      console.log(`[openwa] Rebuilding native modules for Electron ${electronVersion}...`);
      // NOTE: --module-dir takes the project root (dir containing package.json
      // + node_modules), not the node_modules dir itself. Scoped to the modules
      // the sidecar actually loads under Electron; unrelated natives (e.g. NAN-
      // based transitive deps of docker tooling) are left untouched.
      run(`node "${rebuildCli}" --version ${electronVersion} --module-dir "${OPENWA_DIR}" --only better-sqlite3`, ROOT);
    } else {
      console.warn('[openwa] @electron/rebuild not found — natives stay built for plain Node (sidecar may fail under Electron).');
    }
  } catch (err) {
    console.warn('[openwa] Native rebuild failed — continuing (sidecar may fail under Electron):', err.message);
  }

  // Verify the entry point the Electron shell expects.
  const candidates = [
    path.join(OPENWA_DIR, 'dist', 'main.js'),
    path.join(OPENWA_DIR, 'dist', 'src', 'main.js'),
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) {
    throw new Error(
      `[openwa] Build finished but no NestJS entry found (looked for ${candidates.join(', ')}). ` +
      'Check the OpenWA repo layout and update electron/main.js openwaEntry accordingly.'
    );
  }
  if (found !== ENTRY) {
    console.log(`[openwa] Entry is at ${found} — normalizing to dist/main.js...`);
    fs.copyFileSync(found, ENTRY);
  }
  console.log('[openwa] Done. Gateway ready to bundle.');
}

main().catch((err) => {
  console.error(err.message || err);
  console.error('\n[openwa] Bundling is OPTIONAL: without ./openwa the exe still works,');
  console.error('it just connects to an external gateway URL from Settings instead.');
  process.exit(1);
});
