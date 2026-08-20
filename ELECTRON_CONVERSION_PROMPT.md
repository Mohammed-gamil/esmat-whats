# Electron Conversion Prompt

Use this as the initial prompt to Claude Code (or paste into a fresh chat with repo access).

---

## Prompt

I want to convert my existing Next.js app into a distributable Electron desktop app (Windows .exe and macOS .dmg). Here is my current architecture:

**Stack:**
- Next.js 15, already has a working production build (\`npm run build\` + \`npm run start\`)
- Prisma ORM with SQLite (local file-based database)
- OpenWA (Puppeteer-based WhatsApp automation) running **in-process** inside the same Next.js server — no separate backend service
- The app is a WhatsApp sales/lead-qualification agent used by multiple sales reps, each running their own standalone local instance with their own WhatsApp session

**Goal:**
Wrap this as an Electron app using **Electron Forge** (not Nextron — I want direct control over the main process, not a framework abstraction). Requirements:

1. **Main process** spawns the existing Next.js production server (\`next start\`) as a child process on app launch, waits for it to be ready (poll \`http://localhost:<port>\` until it responds), then loads that URL into a \`BrowserWindow\`.
2. **Packaging**: bundle the full \`.next\` production build, \`node_modules\`, and Prisma's generated client + query engine binaries into the final app — these must NOT be excluded by Electron Forge's default asar packaging (Prisma's native binaries and Puppeteer's Chromium download need \`asarUnpack\` entries). Give me the exact \`forge.config.js\` / \`electron-builder\` config for this.
3. **SQLite database location**: on first launch, the app should create/use its SQLite file inside the OS-appropriate user data directory (\`app.getPath('userData')\`), not inside the packaged app folder (which may be read-only after install). Show me how to make Prisma's \`DATABASE_URL\` point there dynamically instead of a hardcoded relative path.
4. **Puppeteer/Chromium**: OpenWA needs a working Chromium binary bundled or auto-downloaded post-install. Tell me the tradeoffs between bundling Chromium in the installer (~150-200MB larger) vs. downloading it on first launch, and give me the config for whichever you recommend for a non-technical end user with no terminal access.
5. **System tray**: minimize to tray instead of closing, with a tray icon and right-click menu (Show/Hide, Quit). Keep the background Next.js + OpenWA process alive while minimized.
6. **Native notifications**: trigger an OS notification (via Electron's \`Notification\` API) when specific backend events fire — I'll tell you the event names, wire up an IPC channel from the Next.js API routes to the Electron main process for this (e.g. via a local WebSocket or a polling endpoint, since Next.js API routes can't directly call Electron IPC).
7. **Auto-start on boot**: use \`app.setLoginItemSettings\` for Windows/macOS.
8. **Auto-update**: set up \`electron-updater\` with a GitHub Releases (or generic HTTP) provider so I can push fixes to reps without manual reinstall. Include the version-check and download-progress UI hook points.
9. **Graceful shutdown**: when the Electron app quits, make sure the child Next.js process and any Puppeteer/Chromium instances are actually killed (not orphaned) — handle this for both normal quit and forced quit on Windows.

**What I need from you:**
- Full \`forge.config.js\`, \`main.js\` (Electron main process), and \`preload.js\` if needed
- The exact changes to \`package.json\` scripts
- A step-by-step first-run checklist so I can test this locally before building the installer
- Flag anything in my stack (Prisma binary targets, Puppeteer's Chromium path, native modules) that commonly breaks Electron packaging, before I hit it

Ask me for any file contents you need (package.json, next.config.js, prisma schema, current OpenWA init code) before writing the implementation.
