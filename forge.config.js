// Electron Forge — Single-EXE Windows packaging.
// Produces ONE Setup.exe (Squirrel) that installs and runs:
//   Local API + Vite UI backend + OpenWA gateway sidecar + desktop shell.
// No Node.js, Docker, or Postgres needed on the target PC.
//
// Prerequisites before `electron-forge make`:
//   1. `npm run build`                    (Vite UI + esbuild API server in .stage/backend)
//   2. `node scripts/fetch-openwa.js`            (clones + builds OpenWA sidecar, optional)
//   3. `node scripts/prepare-openwa-bundle.js`   (stages sidecar into ./openwa-bundle)
const path = require('path');
const fs = require('fs');
const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');
const { obfuscateElectronBuild } = require('./scripts/protect-build');

const root = __dirname;
const has = (p) => { try { return fs.existsSync(path.join(root, p)); } catch { return false; } };

// Only reference icon files that actually exist — missing icons must not fail the build.
const iconBase = path.join(root, 'public', 'icon');
const iconIco = path.join(root, 'public', 'icon.ico');
const setupIcon = has('public/icon.ico') ? iconIco : undefined;
const signingCertificate = process.env.WIN_CSC_LINK;
const signingPassword = process.env.WIN_CSC_KEY_PASSWORD;
const loadingGif = has('public/installer-splash.gif')
  ? path.join(root, 'public', 'installer-splash.gif')
  : undefined;

// Bundle the OpenWA sidecar only when staged (keeps dev builds light).
// scripts/prepare-openwa-bundle.js stages ./openwa-bundle (dist + prod
// node_modules + dashboard SPA + Chromium). A single STRING entry is used
// because @electron/packager copies extraResource by basename and does not
// support {from,to} remapping — the staging dir's basename is what lands in
// resources/ (resources/openwa-bundle), which electron/main.js expects.
const extraResource = [
  './.stage/backend',   // -> resources/backend/server.js (local API + Vite UI)
  './public',           // -> resources/public (icons + static assets)
  './prisma',           // -> resources/prisma (schema for first-run SQLite init)
];
if (has('openwa-bundle/dist/main.js')) {
  extraResource.push('./openwa-bundle'); // -> resources/openwa-bundle/...
}

module.exports = {
  packagerConfig: {
    name: 'Whats-Flow',
    executableName: 'whats-flow',
    ...(has('public/icon.ico') ? { icon: iconBase } : {}),
    asar: {
      unpack: '**/*.node',
    },
    prune: true,
    extraResource,
    ignore: [
      /^\/\.git($|\/)/,
      /^\/\.vscode($|\/)/,
      /^\/\.agents($|\/)/,
      /^\/\.github($|\/)/,
      /^\/license-server($|\/)/, // NEVER ship license server or private key inside customer exe!
      /^\/\.vault-key$/,
      /^\/openwa($|\/)/, // sources never ship; sidecar ships via staged openwa-bundle extraResource
      /^\/openwa-bundle($|\/)/, // staged sidecar ships via extraResource, never inside app.asar
      /^\/openwa\/data($|\/)/,
      /^\/openwa\/\.wwebjs_cache($|\/)/,
      /^\/openwa\/\.wwebjs_auth($|\/)/,
      /^\/openwa\/node_modules($|\/)/,
      /^\/.env$/, // never ship local secrets; runtime keys come from Settings UI / env
      // Build-time-only root deps: the Electron shell never requires them (the
      // backend runs from resources/backend with its own bundled server.js, and
      // the shell only needs electron-squirrel-startup + electron-updater).
      /^\/node_modules\/react($|\/)/,
      /^\/node_modules\/react-dom($|\/)/,
      /^\/node_modules\/@prisma($|\/)/,
      /^\/node_modules\/\.prisma($|\/)/,
      /^\/node_modules\/axios($|\/)/,
      /^\/node_modules\/clsx($|\/)/,
      /^\/node_modules\/form-data($|\/)/,
      /^\/node_modules\/ioredis($|\/)/,
      /^\/node_modules\/\.cache($|\/)/,
      /^\/node_modules\/\.vite($|\/)/,
      /^\/node_modules\/\.bin($|\/)/,
      /^\/node_modules\/lucide-react($|\/)/,
      /^\/node_modules\/motion($|\/)/,
      /^\/node_modules\/motion-dom($|\/)/,
      /^\/node_modules\/motion-utils($|\/)/,
      /^\/node_modules\/framer-motion($|\/)/,
      /^\/node_modules\/scheduler($|\/)/,
      /^\/node_modules\/@ioredis($|\/)/,
      /^\/node_modules\/tailwind-merge($|\/)/,
      /^\/node_modules\/xlsx($|\/)/,
      /^\/node_modules\/zod($|\/)/,
      /^\/node_modules\/@img($|\/)/,
      /^\/node_modules\/sharp($|\/)/,
      /^\/node_modules\/codepage($|\/)/,
      /^\/node_modules\/cfb($|\/)/,
      /^\/node_modules\/wmf($|\/)/,
      /^\/node_modules\/ssf($|\/)/,
      /^\/node_modules\/@types($|\/)/,
      /^\/node_modules\/typescript($|\/)/,
      /^\/prisma($|\/)/,
      /^\/tsconfig\.tsbuildinfo$/,
      /^\/node_modules\/\.package-lock\.json$/,
      /^\/scratch($|\/)/,
      /^\/src\/__tests__($|\/)/,
      /^\/\.next($|\/)/,
      /^\/out($|\/)/,
      /^\/wa-ai-sales-film($|\/)/,
      /^\/scratch-asar-agg\.js$/,
      /^\/build-windows\.bat$/,
      /\.py$/,
      /\.ipynb$/,
      /\.map$/,
      /\.zip$/,
      /\.log$/,
      /^\/\.stage($|\/)/,
      /^\/dist-ui($|\/)/,
      /^\/src($|\/)/,
      /^\/scripts($|\/)/,
      /^\/index\.html$/,
      /^\/vite\.config\.ts$/,
      /\.md$/,
      /^\/\.gitmodules$/,
    ],
    win32metadata: {
      CompanyName: 'quart-ai',
      FileDescription: 'Whats-Flow by quart-ai — standalone desktop app (UI + API + OpenWA gateway)',
      ProductName: 'Whats-Flow',
    },
  },
  rebuildConfig: {},
  plugins: [
    new FusesPlugin({
      version: FuseVersion.V1,
      // Required true because electron/main.js spawns Next.js standalone & OpenWA with ELECTRON_RUN_AS_NODE=1
      [FuseV1Options.RunAsNode]: true,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
  hooks: {
    packageAfterCopy: async (_forgeConfig, buildPath) => {
      obfuscateElectronBuild(buildPath);
    },
  },
  makers: [
    {
      // THE single exe: Windows installer (Setup.exe). Double-click to install & run.
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'whats_flow',
        title: 'Whats-Flow',
        authors: 'quart-ai',
        description: 'Whats-Flow by quart-ai — WhatsApp automation & AI sales desktop app',
        noDelta: true,
        noMsi: true,
        ...(signingCertificate ? {
          certificateFile: signingCertificate,
          ...(signingPassword ? { certificatePassword: signingPassword } : {}),
        } : {}),
        ...(setupIcon ? { setupIcon } : {}),
        ...(loadingGif ? { loadingGif } : {}),
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'linux', 'win32'],
    },
    {
      name: '@electron-forge/maker-deb',
      config: {
        options: {
          categories: ['Office', 'Utility'],
        },
      },
    },
  ],
};
