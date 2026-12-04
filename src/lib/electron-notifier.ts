import http from 'http';

const ELECTRON_NOTIFY_PORT = 39281;

export interface NotificationPayload {
  title: string;
  body: string;
  type?: 'info' | 'urgent' | 'success' | 'warning';
}

/**
 * Triggers a native OS notification via the Electron main process HTTP bridge.
 * Fails silently if not running inside the Electron desktop wrapper.
 */
export async function sendDesktopNotification(payload: NotificationPayload): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const data = JSON.stringify(payload);
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: ELECTRON_NOTIFY_PORT,
          path: '/notify',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data),
          },
          timeout: 1000,
        },
        (res) => {
          resolve(res.statusCode === 200);
        }
      );

      req.on('error', () => {
        // Electron not active or listener offline
        resolve(false);
      });

      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });

      req.write(data);
      req.end();
    } catch {
      resolve(false);
    }
  });
}
