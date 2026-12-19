// Electron Builder configuration — produces a clean one-click NSIS Windows Installer
// (no Admin UAC, installs into %LocalAppData%\Programs\Whats-Flow, auto-launches) + Portable ZIP.
const fs = require('fs');
const path = require('path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

const root = __dirname;
const has = (rel) => {
  try {
    return fs.existsSync(path.join(root, rel));
  } catch {
    return false;
  }
};

const extraResources = [
  { from: '.stage/backend', to: 'backend', filter: ['**/*'] },
  { from: 'public', to: 'public', filter: ['**/*'] },
  { from: 'prisma', to: 'prisma', filter: ['**/*'] },
];
if (has('openwa-bundle/dist/main.js')) {
  extraResources.push({ from: 'openwa-bundle', to: 'openwa-bundle', filter: ['**/*'] });
}

module.exports = {
  appId: 'com.quart.whatsflow',
  productName: 'Whats-Flow',
  copyright: 'Copyright © quart-ai',
  asar: true,
  asarUnpack: ['**/*.node'],
  compression: 'normal',
  npmRebuild: false,
  buildDependenciesFromSource: false,
  directories: {
    output: 'out',
    buildResources: 'build',
  },
  // Electron main uses only built-in Node/Electron APIs; UI + API are pre-bundled in resources/backend.
  files: [
    'electron/**/*',
    'package.json',
    '!electron/**/*.map',
    '!node_modules/**/*',
  ],
  extraResources,
  win: {
    executableName: 'whats-flow',
    ...(has('public/icon.ico') ? { icon: 'public/icon.ico' } : {}),
    target: [
      { target: 'nsis', arch: ['x64'] },
      { target: 'zip', arch: ['x64'] },
    ],
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowElevation: false,
    allowToChangeInstallationDirectory: true,
    runAfterFinish: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Whats-Flow',
    deleteAppDataOnUninstall: false,
    installerSidebar: 'build/installerSidebar.bmp',
    installerHeader: 'build/installerHeader.bmp',
    uninstallerSidebar: 'build/installerSidebar.bmp',
    include: 'build/installer.nsh',
    artifactName: 'Whats-Flow-${version}-Setup.${ext}',
  },
  mac: {
    category: 'public.app-category.productivity',
    target: ['dmg', 'zip'],
  },
  afterPack: async (context) => {
    const resDir =
      context.electronPlatformName === 'darwin'
        ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
        : path.join(context.appOutDir, 'resources');

    // electron-builder strips node_modules from extraResources; copy our pruned runtime modules in afterPack.
    const stageBackendNm = path.join(root, '.stage', 'backend', 'node_modules');
    if (fs.existsSync(stageBackendNm)) {
      fs.cpSync(stageBackendNm, path.join(resDir, 'backend', 'node_modules'), { recursive: true });
    }
    const openwaNm = path.join(root, 'openwa-bundle', 'node_modules');
    if (fs.existsSync(openwaNm) && fs.existsSync(path.join(resDir, 'openwa-bundle'))) {
      fs.cpSync(openwaNm, path.join(resDir, 'openwa-bundle', 'node_modules'), { recursive: true });
    }

    if (context.electronPlatformName !== 'win32') return;
    const exePath = path.join(context.appOutDir, 'whats-flow.exe');
    if (!fs.existsSync(exePath)) return;
    await flipFuses(exePath, {
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: true,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    });
    console.log('[electron-builder] Applied Electron Fuses to', exePath);
  },
};
