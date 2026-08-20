# WhatsApp AI Sales Agent — Electron Desktop Packaging Guide & Architecture

This guide details the complete Electron architecture for wrapping this Next.js 15 + Prisma + OpenWA application into a standalone desktop application using **Electron Forge**.

---

## 📁 Recommended Electron File Structure

```
├── electron/
│   ├── main.js             # Electron main process (spawns Next.js + manages tray & notifications)
│   ├── preload.js          # Context bridge for renderer process
│   └── updater.js          # electron-updater logic & event forwarder
├── forge.config.js         # Electron Forge packaging & asarUnpack configuration
├── ELECTRON_CONVERSION_PROMPT.md
└── package.json            # Electron scripts & dependencies
```

---

## 1. Electron Main Process (`electron/main.js`)

```javascript
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');

let mainWindow = null;
let tray = null;
let serverProcess = null;
let isQuitting = false;

const PORT = process.env.PORT || 3000;
const SERVER_URL = `http://localhost:${PORT}`;

// 1. Dynamic UserData SQLite Database Path for Prisma
function setupUserDataDatabase() {
  const userDataPath = app.getPath('userData');
  const dbDir = path.join(userDataPath, 'database');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const dbPath = path.join(dbDir, 'dev.db');
  process.env.DATABASE_URL = `file:${dbPath}`;
  return dbPath;
}

// 2. Poll server readiness
function waitForServer(url, timeoutMs = 45000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      http.get(url, (res) => {
        if (res.statusCode === 200 || res.statusCode === 304 || res.statusCode === 307) {
          resolve(true);
        } else {
          retry();
        }
      }).on('error', () => {
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - startTime > timeoutMs) {
        reject(new Error(`Timed out waiting for server at ${url}`));
      } else {
        setTimeout(check, 500);
      }
    };

    check();
  });
}

// 3. Start Next.js child process
function startNextServer() {
  setupUserDataDatabase();

  const isDev = !app.isPackaged;
  const appRoot = isDev ? process.cwd() : process.resourcesPath;

  const env = {
    ...process.env,
    PORT: PORT.toString(),
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
  };

  const nextBinary = path.join(appRoot, 'node_modules', 'next', 'dist', 'bin', 'next');

  serverProcess = spawn(process.execPath, [nextBinary, 'start', '-p', PORT.toString()], {
    cwd: appRoot,
    env,
    stdio: 'pipe',
  });

  serverProcess.stdout.on('data', (data) => console.log(`[Next.js]: ${data}`));
  serverProcess.stderr.on('data', (data) => console.error(`[Next.js Error]: ${data}`));

  serverProcess.on('exit', (code) => {
    console.log(`[Next.js] exited with code ${code}`);
  });
}

// 4. Create Main App Window
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    icon: path.join(__dirname, '..', 'public', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(SERVER_URL);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

// 5. Setup System Tray
function setupTray() {
  const iconPath = path.join(__dirname, '..', 'public', 'tray-icon.png');
  tray = new Tray(iconPath);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open Dashboard',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit WhatsApp Agent',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip('WhatsApp AI Sales Agent');
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    mainWindow.show();
    mainWindow.focus();
  });
}

// 6. Graceful Child Process Cleanup
function killChildProcesses() {
  if (serverProcess) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', serverProcess.pid, '/f', '/t']);
    } else {
      serverProcess.kill('SIGTERM');
    }
    serverProcess = null;
  }
}

// 7. Lifecycle Hooks
app.whenReady().then(async () => {
  // Auto-start on boot
  app.setLoginItemSettings({
    openAtLogin: true,
    path: app.getPath('exe'),
  });

  startNextServer();
  setupTray();

  try {
    await waitForServer(SERVER_URL);
    createWindow();
  } catch (err) {
    console.error('Failed to connect to Next.js server:', err);
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  killChildProcesses();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Keep app alive in tray
  }
});
```

---

## 2. Electron Preload Script (`electron/preload.js`)

```javascript
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  sendNotification: (title, body) => ipcRenderer.send('notify', { title, body }),
  checkForUpdates: () => ipcRenderer.send('check-updates'),
  onUpdateStatus: (callback) => ipcRenderer.on('update-status', (_event, value) => callback(value)),
});
```

---

## 3. Electron Forge Configuration (`forge.config.js`)

```javascript
const path = require('path');

module.exports = {
  packagerConfig: {
    name: 'WhatsApp AI Sales Agent',
    executableName: 'whatsapp-ai-sales-agent',
    icon: './public/icon',
    asar: {
      unpack: [
        '**/node_modules/@prisma/engines/**',
        '**/node_modules/@prisma/client/**',
        '**/node_modules/puppeteer/**',
        '**/node_modules/puppeteer-core/**',
        '**/prisma/**',
        '**/.next/**',
      ],
    },
    ignore: [
      /^\/\.git/,
      /^\/\.vscode/,
      /^\/openwa\/data/,
      /^\/scratch/,
    ],
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'whatsapp_ai_sales_agent',
        authors: 'Company Name',
        description: 'Autonomous WhatsApp AI Sales Representative Platform',
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'linux', 'win32'],
    },
    {
      name: '@electron-forge/maker-dmg',
      config: {
        format: 'ULFO',
      },
    },
  ],
};
```

---

## 4. Prisma & SQLite Strategy in Desktop Environment

1. **Native Engine Binaries**:
   Update `prisma/schema.prisma` to include platform-specific binary targets:
   ```prisma
   generator client {
     provider      = "prisma-client-js"
     binaryTargets = ["native", "windows", "darwin", "darwin-arm64", "debian-openssl-3.0.x"]
   }
   ```
2. **Dynamic Database Resolution**:
   In `src/lib/prisma.ts`, configure Prisma to resolve `process.env.DATABASE_URL` dynamically initialized in the user's local `userData` folder.

---

## 5. Chromium & Puppeteer Bundling Recommendation

* **Recommendation**: **Bundle Chromium inside the installer** via Puppeteer cache.
* **Why**: Sales reps with non-admin accounts or restrictive enterprise firewalls will fail if the app tries to download Chromium on first run. Bundling increases installer size by ~160MB but ensures 100% offline installation reliability.
