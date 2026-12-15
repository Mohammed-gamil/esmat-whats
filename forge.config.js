// Electron Forge — Single-EXE Windows packaging.
// Produces ONE Setup.exe (Squirrel) that installs and runs:
//   Next.js standalone server + OpenWA gateway sidecar + desktop shell.
// No Node.js, Docker, or Postgres needed on the target PC.
//
// Prerequisites before `electron-forge make`:
//   1. `npm run build`                    (Next.js standalone output in .next/standalone)
//   2. `node scripts/prepare-standalone.js`      (copies static/public/prisma in)
//   3. `node scripts/fetch-openwa.js`            (clones + builds OpenWA sidecar, optional)
//   4. `node scripts/prepare-openwa-bundle.js`   (stages sidecar into ./openwa-bundle)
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

// Bundle the OpenWA sidecar only when staged (keeps dev builds light).
// scripts/prepare-openwa-bundle.js stages ./openwa-bundle (dist + prod
// node_modules + dashboard SPA + Chromium). A single STRING entry is used
// because @electron/packager copies extraResource by basename and does not
// support {from,to} remapping — the staging dir's basename is what lands in
// resources/ (resources/openwa-bundle), which electron/main.js expects.
const extraResource = [
  './.next/standalone', // -> resources/standalone/server.js (Next.js production server)
  './public',           // -> resources/public (icons + static assets)
  './prisma',           // -> resources/prisma (schema for first-run SQLite init)
];
if (has('openwa-bundle/dist/main.js')) {
  extraResource.push('./openwa-bundle'); // -> resources/openwa-bundle/...
}

module.exports = {
  packagerConfig: {
    name: 'WhatsApp AI Sales Agent',
    executableName: 'whatsapp-ai-sales-agent',
    ...(has('public/icon.ico') ? { icon: iconBase } : {}),
    asar: true,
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
      // dashboard runs from .next/standalone with its own module tree, and the
      // shell only needs electron-squirrel-startup + electron-updater, kept).
      /^\/node_modules\/next($|\/)/,
      /^\/node_modules\/react($|\/)/,
      /^\/node_modules\/react-dom($|\/)/,
      /^\/node_modules\/@prisma($|\/)/,
      /^\/node_modules\/\.prisma($|\/)/,
      /^\/node_modules\/axios($|\/)/,
      /^\/node_modules\/clsx($|\/)/,
      /^\/node_modules\/form-data($|\/)/,
      /^\/node_modules\/ioredis($|\/)/,
      /^\/node_modules\/lucide-react($|\/)/,
      /^\/node_modules\/tailwind-merge($|\/)/,
      /^\/node_modules\/xlsx($|\/)/,
      /^\/node_modules\/zod($|\/)/,
      // Build-time-only artifacts that used to bloat app.asar by ~385 MB. The
      // dashboard runs from .next/standalone (its own module tree); the Electron
      // shell only requires electron-squirrel-startup + electron-updater, so
      // these are pure dead weight inside the asar:
      /^\/node_modules\/@next($|\/)/, // @next/swc-* native compilers (~231 MB, build-time only)
      /^\/node_modules\/\.cache($|\/)/, // webpack/next build cache (~110 MB)
      /^\/node_modules\/@img($|\/)/, // sharp native bundles (~37 MB, unused by the shell)
      /^\/node_modules\/sharp($|\/)/,
      /^\/node_modules\/codepage($|\/)/, // xlsx transitive deps (xlsx itself is already ignored)
      /^\/node_modules\/cfb($|\/)/,
      /^\/node_modules\/wmf($|\/)/,
      /^\/node_modules\/ssf($|\/)/,
      /^\/tsconfig\.tsbuildinfo$/,
      /^\/node_modules\/\.package-lock\.json$/,
      /^\/scratch($|\/)/,
      /^\/src\/__tests__($|\/)/,
      /\.zip$/,
      /\.log$/,
      /^\/\.next($|\/)/, // full .next NOT packaged — standalone/ is instead
    ],
    win32metadata: {
      CompanyName: 'WhatsApp AI Sales Agent',
      FileDescription: 'WhatsApp AI Sales Agent — standalone desktop app (dashboard + gateway in one exe)',
      ProductName: 'WhatsApp AI Sales Agent',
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
        name: 'whatsapp_ai_sales_agent',
        authors: 'WhatsApp AI Sales Agent Team',
        description: 'Autonomous WhatsApp AI Sales Representative — dashboard + gateway in one app',
        noDelta: true,
        noMsi: true,
        ...(signingCertificate ? {
          certificateFile: signingCertificate,
          ...(signingPassword ? { certificatePassword: signingPassword } : {}),
        } : {}),
        ...(setupIcon ? { setupIcon } : {}),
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
