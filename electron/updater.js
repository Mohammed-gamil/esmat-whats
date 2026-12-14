const fs = require('fs');
const path = require('path');
const { autoUpdater, ipcMain, app } = require('electron');

function resolveGithubRepo() {
  if (process.env.GITHUB_UPDATES_REPO && process.env.GITHUB_UPDATES_REPO.trim()) {
    return process.env.GITHUB_UPDATES_REPO.trim();
  }
  try {
    const cfgPath = path.join(__dirname, 'update-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg && typeof cfg.repo === 'string' && cfg.repo.trim()) {
        return cfg.repo.trim();
      }
    }
  } catch { /* ignore invalid config */ }
  return '';
}

function initAutoUpdater(mainWindow) {
  if (!app.isPackaged || process.platform !== 'win32') {
    console.log('[AutoUpdater]: Skipped (dev mode or non-Windows platform).');
    return;
  }

  const repo = resolveGithubRepo();
  if (!repo || !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) {
    console.log('[AutoUpdater]: No GitHub repo configured in electron/update-config.json — skipping updates.');
    return;
  }

  const feedUrl = `https://github.com/${repo}/releases/latest/download`;
  autoUpdater.setFeedURL({ url: feedUrl });

  function sendStatusToWindow(status, payload = {}) {
    console.log(`[AutoUpdater]: ${status}`, payload);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-status', { status, ...payload });
    }
  }

  autoUpdater.on('checking-for-update', () => {
    sendStatusToWindow('checking');
  });

  autoUpdater.on('update-available', () => {
    sendStatusToWindow('available');
  });

  autoUpdater.on('update-not-available', () => {
    sendStatusToWindow('not-available');
  });

  autoUpdater.on('error', (err) => {
    sendStatusToWindow('error', { error: err?.message || 'Update check failed' });
  });

  autoUpdater.on('update-downloaded', (_event, releaseNotes, releaseName) => {
    sendStatusToWindow('downloaded', { version: releaseName || 'latest', releaseNotes: releaseNotes || '' });
  });

  // Squirrel autoUpdater downloads automatically once checkForUpdates finds a new release.
  ipcMain.on('check-for-updates', () => {
    try {
      autoUpdater.checkForUpdates();
    } catch (err) {
      sendStatusToWindow('error', { error: err?.message || 'Update check failed' });
    }
  });

  ipcMain.on('download-update', () => {
    try {
      autoUpdater.checkForUpdates();
    } catch (err) {
      sendStatusToWindow('error', { error: err?.message || 'Update check failed' });
    }
  });

  ipcMain.on('install-update', () => {
    autoUpdater.quitAndInstall();
  });

  // Initial background check 10s after launch (never touches %APPDATA% license/DB files)
  setTimeout(() => {
    try {
      autoUpdater.checkForUpdates();
    } catch { /* ignore background check errors */ }
  }, 10000);
}

module.exports = { initAutoUpdater };
