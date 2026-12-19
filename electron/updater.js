// License-Server-Driven Auto-Updater (direct installer download + SHA-256 & PE verification)
const { app, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { DEFAULT_LICENSE_SERVER_URL } = require('./license/public-key');

let activeWindow = null;
let latestManifest = null;
let downloadedInstallerPath = null;
let isDownloading = false;

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split(/[-+]/)[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split(/[-+]/)[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function sendStatus(status, extra = {}) {
  try {
    if (activeWindow && !activeWindow.isDestroyed()) {
      activeWindow.webContents.send('update-status', { status, ...extra });
    }
  } catch { /* ignore */ }
}

function fetchJson(targetUrl, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.get(targetUrl, { timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return fetchJson(new URL(res.headers.location, targetUrl).toString(), timeoutMs).then(resolve, reject);
      }
      let raw = '';
      res.on('data', (chunk) => { raw += chunk.toString('utf8'); });
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw || '{}'));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Update check timed out')); });
    req.on('error', reject);
  });
}

function downloadFileWithRedirects(targetUrl, destPath, onProgress, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.get(targetUrl, { timeout: 60000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) return reject(new Error('Too many redirects while downloading update'));
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        return downloadFileWithRedirects(nextUrl, destPath, onProgress, redirectsLeft - 1).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
      }

      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let received = 0;
      const hash = crypto.createHash('sha256');
      const file = fs.createWriteStream(destPath);

      res.on('data', (chunk) => {
        received += chunk.length;
        hash.update(chunk);
        if (total > 0) {
          onProgress(Math.min(99, Math.round((received / total) * 100)));
        }
      });

      res.pipe(file);
      file.on('finish', () => {
        file.close(() => resolve({ filePath: destPath, sha256: hash.digest('hex'), received, total }));
      });
      file.on('error', (err) => {
        fs.rmSync(destPath, { force: true });
        reject(err);
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Update download timed out')); });
    req.on('error', reject);
  });
}

async function checkForUpdates() {
  const baseUrl = (process.env.LICENSE_SERVER_URL || DEFAULT_LICENSE_SERVER_URL).trim().replace(/\/+$/, '');
  const currentVersion = app.getVersion();
  sendStatus('checking', { currentVersion });

  try {
    const data = await fetchJson(`${baseUrl}/api/updates/latest?currentVersion=${encodeURIComponent(currentVersion)}`);
    latestManifest = data;
    const latestVersion = String(data.latestVersion || currentVersion);
    const minRequiredVersion = String(data.minRequiredVersion || '1.0.0');
    const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;
    const forceUpdate = compareSemver(minRequiredVersion, currentVersion) > 0;

    if (updateAvailable || forceUpdate) {
      sendStatus('available', {
        currentVersion,
        version: latestVersion,
        minRequiredVersion,
        forceUpdate,
        downloadUrl: data.downloadUrl || '',
        sha256: data.sha256 || '',
        releaseNotes: data.releaseNotes || '',
      });
    } else {
      sendStatus('up-to-date', { currentVersion, version: latestVersion });
    }
  } catch (err) {
    sendStatus('error', { currentVersion, error: err?.message || 'Could not check for updates' });
  }
}

function isValidWindowsExecutable(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 1024 * 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, header, 0, 2, 0);
    fs.closeSync(fd);
    return bytesRead === 2 && header[0] === 0x4d && header[1] === 0x5a; // 'MZ'
  } catch {
    return false;
  }
}

function getUpdatesDir() {
  try {
    const dir = path.join(app.getPath('userData'), 'updates');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return os.tmpdir();
  }
}

async function downloadUpdate() {
  if (isDownloading) return;
  if (!latestManifest?.downloadUrl) {
    return sendStatus('error', { error: 'No installer download URL published for this release yet.' });
  }

  isDownloading = true;
  const version = String(latestManifest.latestVersion || 'latest').replace(/[^a-zA-Z0-9._-]/g, '');
  const destPath = path.join(getUpdatesDir(), `Whats-Flow-Update-${version}.exe`);
  const partPath = `${destPath}.part`;
  sendStatus('downloading', { version, percent: 0 });

  try {
    try { fs.rmSync(partPath, { force: true }); } catch {}
    const { sha256, received, total } = await downloadFileWithRedirects(latestManifest.downloadUrl, partPath, (percent) => {
      sendStatus('downloading', { version, percent });
    });

    if (total > 0 && received < total) {
      fs.rmSync(partPath, { force: true });
      downloadedInstallerPath = null;
      sendStatus('error', {
        version,
        error: `Update download was incomplete (${received} / ${total} bytes). Please try again.`,
      });
      return;
    }

    const expectedSha = String(latestManifest.sha256 || '').trim().toLowerCase();
    if (expectedSha && expectedSha.length === 64 && sha256.toLowerCase() !== expectedSha) {
      fs.rmSync(partPath, { force: true });
      downloadedInstallerPath = null;
      sendStatus('error', {
        version,
        error: 'Update installer SHA-256 verification failed. Aborted for safety.',
      });
      return;
    }

    if (process.platform === 'win32' && !isValidWindowsExecutable(partPath)) {
      fs.rmSync(partPath, { force: true });
      downloadedInstallerPath = null;
      sendStatus('error', {
        version,
        error: 'Downloaded update file is not a valid Windows installer. Please download it directly from GitHub Releases.',
      });
      return;
    }

    try { fs.rmSync(destPath, { force: true }); } catch {}
    fs.renameSync(partPath, destPath);

    downloadedInstallerPath = destPath;
    sendStatus('downloaded', {
      version,
      percent: 100,
      forceUpdate: compareSemver(latestManifest.minRequiredVersion || '1.0.0', app.getVersion()) > 0,
    });
  } catch (err) {
    try { fs.rmSync(partPath, { force: true }); } catch {}
    sendStatus('error', { version, error: err?.message || 'Update download failed.' });
  } finally {
    isDownloading = false;
  }
}

async function launchInstallerAndQuit(installerPath) {
  if (!installerPath || !fs.existsSync(installerPath)) {
    sendStatus('error', { error: 'Installer not downloaded yet.' });
    return;
  }

  if (process.platform === 'win32' && !isValidWindowsExecutable(installerPath)) {
    try { fs.rmSync(installerPath, { force: true }); } catch {}
    downloadedInstallerPath = null;
    sendStatus('error', {
      error: 'The downloaded installer appears corrupt or blocked. Please download the latest setup directly from GitHub Releases.',
    });
    return;
  }

  try {
    if (process.platform === 'win32') {
      // shell.openPath uses ShellExecuteW — avoids spawn UNKNOWN with SmartScreen/MOTW/elevation
      const shellErr = await shell.openPath(installerPath);
      if (shellErr) {
        console.warn('[updater] shell.openPath returned:', shellErr);
        // Fallback: reveal file in Explorer so user can run it directly
        shell.showItemInFolder(installerPath);
        sendStatus('error', {
          error: `Could not auto-launch installer (${shellErr}). We opened its folder — please double-click it to finish updating.`,
        });
        return;
      }
      setTimeout(() => { app.quit(); }, 800);
      return;
    }

    const child = spawn(installerPath, [], { detached: true, stdio: 'ignore' });
    child.on('error', (err) => {
      console.error('[updater] spawn error:', err?.message || err);
      sendStatus('error', { error: `Failed to launch installer: ${err?.message || 'Unknown error'}` });
    });
    child.unref();
    setTimeout(() => { app.quit(); }, 600);
  } catch (err) {
    console.error('[updater] launchInstallerAndQuit error:', err?.message || err);
    try { shell.showItemInFolder(installerPath); } catch {}
    sendStatus('error', {
      error: `Failed to launch installer (${err?.message || 'UNKNOWN'}). The installer folder has been opened so you can run it manually.`,
    });
  }
}

function initAutoUpdater(mainWindow) {
  activeWindow = mainWindow;

  ipcMain.removeAllListeners('check-for-updates');
  ipcMain.removeAllListeners('download-update');
  ipcMain.removeAllListeners('install-update');

  ipcMain.on('check-for-updates', () => { void checkForUpdates(); });
  ipcMain.on('download-update', () => { void downloadUpdate(); });
  ipcMain.on('install-update', () => { void launchInstallerAndQuit(downloadedInstallerPath); });

  if (app.isPackaged) {
    setTimeout(() => { void checkForUpdates(); }, 5000);
    const timer = setInterval(() => { void checkForUpdates(); }, 6 * 60 * 60 * 1000);
    if (timer.unref) timer.unref();
  }
}

module.exports = { initAutoUpdater, compareSemver };
