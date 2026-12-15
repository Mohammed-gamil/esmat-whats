<p align="center">
  <img src="public/brand/quart-logo.png" alt="quart-ai" height="64" />
</p>
<p align="center">
  <img src="public/brand/quart-mascot-wave.png" alt="quart-ai mascot" width="150" />
</p>

<h1 align="center">Whats-Flow — by quart-ai</h1>

<p align="center">
  Standalone Windows Desktop WhatsApp Automation, Live Inbox &amp; AI Auto-Reply Platform
</p>

---

## 1. Architecture Overview (2 Independent Parts)

Whats-Flow is split into two self-contained parts:

1. **Desktop Application (`Setup.exe`)** — Installed by end users on Windows. Includes:
   - **Electron** desktop shell (`electron/main.js`) with **quart-ai** branding, system tray, and Squirrel auto-updater.
   - **React + Vite** dashboard (`src/renderer/`, `src/components/`).
   - **Embedded local Node API** (`src/server/`, bundled with `esbuild`) listening only on `127.0.0.1`.
   - **OpenWA Gateway sidecar** (`openwa-bundle`) running locally on `127.0.0.1:2785`.
   - **100% Local Databases on `C:\`** (`%APPDATA%\Whats-Flow\`) — SQLite via Prisma + OpenWA SQLite (`openwa.sqlite` / `main.sqlite`). End users never need Node.js, Docker, or Postgres.
2. **License Server (`license-server/`)** — Hosted by you (VPS / Docker). Issues and renews 24-hour Ed25519-signed HWID-bound leases and serves the `/admin` dashboard.

---

## 2. Building the Windows Installer (`Setup.exe`)

### Prerequisites (Build Machine)
- **Windows 10/11 (x64)** (required by Squirrel.Windows)
- **Node.js 22 LTS** & npm
- **Python 3.10+** with Pillow (`pip install pillow`) — generates `public/icon.ico` and the animated **quart-ai** `public/installer-splash.gif`
- **Git** (to fetch the OpenWA sidecar)

### Step A: Generate Your Production Ed25519 License Keys (Once)
```bash
node scripts/generate-license-keypair.js
```
This outputs:
- `license-server/.env.keys` (`LICENSE_PRIVATE_KEY_B64` + `ADMIN_API_SECRET`) — **keep strictly on your license server; never commit or ship inside the `.exe`**.
- `electron/license/public-key.js` and `src/lib/license/public-key.ts` — embedded inside the desktop app.

Before building, update `DEFAULT_LICENSE_SERVER_URL` in both `public-key` files (or set `LICENSE_SERVER_URL` at build/run time) to point to your deployed license server URL (e.g. `https://license.yourdomain.com`).

### Step B: Configure GitHub Releases Auto-Updates (Optional)
Edit `electron/update-config.json` with your GitHub `owner/repo`:
```json
{
  "repo": "quart-ai/whats-flow"
}
```
When enabled, pushing a `v*` tag triggers `.github/workflows/build-windows.yml`, which builds `Setup.exe`, `RELEASES`, and `*.nupkg` and publishes them to GitHub Releases. Installed apps automatically check `releases/latest/download`.

### Step C: Build Locally
```bash
npm install
pip install pillow
python scripts/generate-icons.py
npm run desktop:exe
```
*(Or double-click `build-windows.bat` on Windows.)*

Output installer files land in `out/make/squirrel.windows/x64/`:
- `whats_flowSetup.exe` — distribute this single `.exe` to customers.
- `RELEASES` and `whats_flow-<version>-full.nupkg` — upload alongside `Setup.exe` if hosting updates.

---

## 3. End-User Installation Guide

1. Download **`whats_flowSetup.exe`** and double-click to install.
   - The **quart-ai** splash screen appears while Squirrel installs the app into `%LOCALAPPDATA%\whats_flow\`.
   - Desktop and Start Menu shortcuts are created automatically.
2. On first launch, Whats-Flow automatically creates all local data folders under `%APPDATA%\Whats-Flow\` on the `C:\` drive:
   - `%APPDATA%\Whats-Flow\database\whatsapp.db` — contacts, templates, DNC, chats, settings.
   - `%APPDATA%\Whats-Flow\openwa-runtime\data\` — OpenWA SQLite databases (`openwa.sqlite`, `main.sqlite`), WhatsApp sessions, and media.
   - `%APPDATA%\Whats-Flow\license.dat` — AES-256-GCM encrypted hardware-locked lease.
   - `%APPDATA%\Whats-Flow\logs\` — sidecar and server logs.
3. **Activate License**:
   - Copy the **PC Hardware ID (HWID)** shown on the activation screen (if needed) or enter your `WA-XXXX-XXXX-XXXX-XXXX` license key.
   - Click **Activate License**. Offline 24-hour signed leases renew automatically in the background whenever online.
4. **Connect WhatsApp & Configure AI**:
   - Open the **Sessions** tab and scan the QR code (or use pairing code).
   - Add your OpenAI / Gemini / Anthropic / Deepgram / Zoho keys in **AI Auto-Reply** settings (encrypted locally).
5. **Updates**:
   - Future updates install automatically into `%LOCALAPPDATA%\whats_flow\app-<version>` without touching `%APPDATA%\Whats-Flow\` (preserving all WhatsApp sessions, databases, and licenses).

---

## 4. License Server Deployment Guide (`license-server/`)

`license-server/` is a zero-dependency Node.js server. **Do not deploy it to serverless ephemeral disks (like Vercel without external storage)** because `licenses.json` must persist across restarts. Use a **VPS / Docker** with a mounted volume.

### Environment Variables (`license-server/.env`)
| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Listening port (default `4100`). |
| `LICENSE_DATA_DIR` | No | Persistent folder for `licenses.json` (default `./data`). |
| `LICENSE_PRIVATE_KEY_B64` | **Yes** | Base64 Ed25519 private key from `scripts/generate-license-keypair.js`. |
| `ADMIN_API_SECRET` | **Yes** | Strong random secret used to sign into `/admin`. |
| `ADMIN_PATH` | No | Admin UI URL path (default `/admin`; change to a custom secret path in production). |
| `TRUST_PROXY` | No | Set `true` behind Nginx/Caddy/Cloudflare so rate limiting uses `X-Forwarded-For`. |
| `ALLOWED_ORIGINS` | No | Comma-separated CORS allowlist (leave empty unless a separate web admin calls it). |

### Option A: Deploy with Docker (Recommended)
```bash
cd license-server
cp .env.example .env
# Edit .env and paste LICENSE_PRIVATE_KEY_B64 and a strong ADMIN_API_SECRET

docker build -t whats-flow-license-server .
docker run -d \
  --name whats-flow-license \
  --restart always \
  -p 127.0.0.1:4100:4100 \
  --env-file .env \
  -v $(pwd)/data:/app/data \
  whats-flow-license-server
```

### Option B: Deploy directly with Node.js (Ubuntu + systemd / PM2)
```bash
cd license-server
cp .env.example .env
# Edit .env with your keys
npm start
```
Example `systemd` unit (`/etc/systemd/system/whats-flow-license.service`):
```ini
[Unit]
Description=Whats-Flow License Server (quart-ai)
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/whats-flow/license-server
EnvironmentFile=/opt/whats-flow/license-server/.env
ExecStart=/usr/bin/node server.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

### Option C: HTTPS Reverse Proxy (Caddy example)
Always terminate TLS (HTTPS) in front of the license server:
```caddyfile
license.yourdomain.com {
    reverse_proxy 127.0.0.1:4100
}
```
*(Remember to set `TRUST_PROXY=true` in `.env` when running behind Caddy or Nginx.)*

### Managing Licenses
- Open `https://license.yourdomain.com/admin` (or your custom `ADMIN_PATH`).
- Sign in with `ADMIN_API_SECRET` to generate keys, set seat limits (`maxSeats`), extend expiry, revoke/reactivate, or reset a customer's HWID.
- Health check endpoint: `GET /health`.
