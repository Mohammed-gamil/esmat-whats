const fs = require('fs');
const path = require('path');
const { autoUpdater } = require('electron-updater');
const { ipcMain, app } = require('electron');

function initAutoUpdater(mainWindow) {
  if (!app.isPackaged) {
    console.log('[AutoUpdater]: Skipped in development mode.');
    return;
  }

  const updateYml = path.join(process.resourcesPath || '', 'app-update.yml');
  if (!fs.existsSync(updateYml)) {
    console.log('[AutoUpdater]: No app-update.yml configured — skipping background checks.');
    return;
  }

  // Auto-updater configuration
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  function sendStatusToWindow(status, payload = {}) {
    console.log(`[AutoUpdater]: ${status}`, payload);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-status', { status, ...payload });
    }
  }

  autoUpdater.on('checking-for-update', () => {
    sendStatusToWindow('checking');
  });

  autoUpdater.on('update-available', (info) => {
    sendStatusToWindow('available', { version: info.version, releaseNotes: info.releaseNotes });
  });

  autoUpdater.on('update-not-available', (info) => {
    sendStatusToWindow('not-available', { version: info.version });
  });

  autoUpdater.on('error', (err) => {
    sendStatusToWindow('error', { error: err.message });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    sendStatusToWindow('downloading', {
      percent: Math.round(progressObj.percent),
      bytesPerSecond: progressObj.bytesPerSecond,
      transferred: progressObj.transferred,
      total: progressObj.total,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendStatusToWindow('downloaded', { version: info.version });
  });

  // IPC Event Handlers
  ipcMain.on('check-for-updates', () => {
    autoUpdater.checkForUpdates().catch((err) => {
      sendStatusToWindow('error', { error: err.message });
    });
  });

  ipcMain.on('download-update', () => {
    autoUpdater.downloadUpdate().catch((err) => {
      sendStatusToWindow('error', { error: err.message });
    });
  });

  ipcMain.on('install-update', () => {
    autoUpdater.quitAndInstall();
  });

  // Initial check 5 seconds after launch
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 5000);
}

module.exports = { initAutoUpdater };
