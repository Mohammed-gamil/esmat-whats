# 📦 Single-EXE Windows Build — WhatsApp AI Sales Agent

One double-clickable **`Setup.exe`** that installs and runs **everything**:

- 🖥️ The AI sales dashboard (Next.js, bundled — no browser/Node needed)
- 📡 The OpenWA WhatsApp gateway (bundled sidecar on port 2785)
- 💾 Local SQLite database (created per-user on first launch, no Postgres/Docker)

The user installs it like any normal Windows program. Internet is only needed
for the WhatsApp QR link + your LLM API calls — not for installation.

---

## Option A — Build on the Windows PC (recommended, one click)

1. Install **Node.js LTS** from https://nodejs.org (or let the script install it).
2. Unzip/copy this project folder onto the Windows PC.
3. **Double-click `build-windows.bat`** and wait (~10–20 min first time:
   it installs deps, builds OpenWA, builds the app, and packages the exe).
4. Find your installer at:
   ```
   out\make\squirrel.windows\x64\WhatsAppAISalesAgent-Setup.exe
   ```
   (the folder opens automatically when the build finishes).
5. Copy that **one file** to any Windows PC → double-click → install → the app
   launches with dashboard + gateway running.

> To rebuild the gateway from scratch later: `node scripts/fetch-openwa.js --force`

## Option B — Build in the cloud (no Windows PC needed for building)

1. Push this repo to GitHub.
2. **Actions → “Build Windows EXE” → Run workflow**.
3. Download the **`windows-setup-exe`** artifact → one `Setup.exe` inside.
4. Distribute that file.

---

## First run on the target PC

1. Double-click the `Setup.exe` → installs to `%LocalAppData%` (no admin needed).
2. The app window opens automatically (`http://127.0.0.1:3000` inside the window).
3. Go to **Step 1: Link WhatsApp Session** → Scan QR / pairing code.
4. WhatsApp data (sessions, QR auth) is stored per-user under
   `%APPDATA%\WhatsApp AI Sales Agent\` — it survives updates.
5. Closing the window **minimizes to the system tray** — the WhatsApp engine
   keeps running. Right-click tray → **Quit WhatsApp Agent** to stop fully.
6. Optional: tray menu → **Start with Windows** for always-on operation.

## If the bundled gateway is missing

`scripts/fetch-openwa.js` is best-effort. If it failed during the build, the exe
still installs and runs fine — it just connects to an **external** gateway:
open **Settings → Gateway URL** and point it at your OpenWA server
(default `http://localhost:2785`). You can check which mode you're in via the
app info (`window.electronAPI.getAppInfo()` → `openwaBundled: true/false`).

## What's bundled (when the OpenWA build succeeds)

| Piece | Source | Where it lands in the installer |
|---|---|---|
| Gateway API (`dist/main.js`) | `openwa-bundle/dist` (NestJS `build:all`, API + dashboard) | `resources/openwa-bundle/dist` |
| Gateway deps incl. native SQLite | `openwa-bundle/node_modules` (rebuilt for Electron's Node ABI) | `resources/openwa-bundle/node_modules` |
| OpenWA dashboard SPA | `openwa-bundle/dashboard/dist` | `resources/openwa-bundle/dashboard/dist` |
| Chromium for whatsapp-web.js | `openwa-bundle/.chrome` (puppeteer cache) | `resources/openwa-bundle/.chrome` |

Build prerequisites on the build machine: **Node.js LTS** + **Visual Studio
Build Tools 2022 with the C++ workload** (needed to compile `better-sqlite3`,
which ships no prebuilt binaries, and to rebuild it for Electron's ABI).

## Technical notes

- `next.config.ts` uses `output: "standalone"` → `.next/standalone/server.js`
  is the production server packed into the installer (no `node_modules/next`
  needed at runtime).
- `scripts/prepare-standalone.js` copies `.next/static`, `public`, and `prisma`
  into the standalone folder after every `npm run build` (Next.js requirement).
- `scripts/prepare-openwa-bundle.js` stages the gateway sidecar (API dist +
  prod `node_modules` + dashboard SPA + pinned Chromium) into `./openwa-bundle`;
  junk (tests, sourcemaps) and stale browsers are pruned, but **all Chrome
  locale packs ship** — the optional `whatsapp-web.js` engine crashes without
  the system locale pack. Chromium is not used by the default engine.
- Sessions default to the **Baileys** engine (`ENGINE_TYPE=baileys`, env
  override `OPENWA_ENGINE`): browser-free WhatsApp WebSocket linking.
- `electron/main.js` (single-instance) starts in order:
  1. OpenWA sidecar `openwa-bundle/dist/main.js` on 127.0.0.1:2785 (if bundled),
  2. Next.js standalone server on 127.0.0.1:3000 (or next free port),
  3. the desktop window once the dashboard responds.
- Sidecar/Next.js output goes to per-user log files (`%APPDATA%\<app>\logs\`),
  never a pipe to the GUI process. On boot the app reaps orphaned session
  browsers and stale profile locks, and raises the whatsapp-web.js auth budget
  (`WWEBJS_AUTH_TIMEOUT_MS=120000`) for slow machines.

## If a session start fails with "Execution context was destroyed"

This is the Chromium/`whatsapp-web.js` engine failing (a Puppeteer/CDP race while
WhatsApp Web reloads, made far worse on Defender-scanned disks). The app now
defaults to the **browser-free Baileys engine** (`ENGINE_TYPE=baileys`), which
links over the raw WhatsApp WebSocket protocol — no Chromium, no profile locks,
QR in ~10s. Only opt back in with `ENGINE_TYPE=whatsapp-web.js` if you need it:

1. Start the session **once** and scan the QR. With Baileys, WhatsApp issues a
   fresh QR after the initial `515 restart required`, so let the card refresh
   once before scanning.
2. If boot ever feels frozen, wait — the first start after a fresh install can
   take minutes while Windows scans ~100k bundle files. Once warmed it boots in
   ~20s. A Windows Defender exclusion for `%APPDATA%\whatsapp-ai-sales-agent`
   removes that cost entirely.
3. Errors are logged to `%APPDATA%\<app>\logs\openwa-sidecar.error.log`.

- Ports auto-shift if busy (3000→3001…, 2785→2786…); the app always wires
  itself to the actual ports.
- Squirrel installer target: `%LocalAppData%` → per-user install, no admin.
- Auto-update: `electron/updater.js` checks on launch (wired for future releases).

## Scripts reference

| Script | What it does |
|---|---|
| `build-windows.bat` | Full one-click Windows build → `out\make\…\*.exe` |
| `npm run desktop:exe` | Same as above, but from a terminal |
| `npm run openwa:fetch` | Clone + build OpenWA into `./openwa` |
| `npm run openwa:bundle` | Stage sidecar into `./openwa-bundle` for Forge |
| `npm run standalone:prepare` | Stage standalone assets for Forge |
| `npm run desktop:make:win` | Package only (after build + prepare) |
| `python3 scripts/generate-icons.py` | Regenerate `icon.png` / `tray-icon.png` / `icon.ico` |
