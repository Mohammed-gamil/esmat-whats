# Project Audit — Whats-Flow (Desktop Application)

Branch: `feat/whats-flow`
Verification run after migration: `prisma generate`, `npm run typecheck` (passed), `npm test` (9 suites, 49/49 tests passed), `npm run build` (Vite UI + esbuild API bundle succeeded). `npm audit` was not run.

## 1. What the project is
**Whats-Flow** is a standalone **Electron** Windows desktop application for WhatsApp outreach, live inbox management, bulk group tools, and AI auto-reply.
- **Desktop shell**: Electron (`electron/main.js`, `electron/preload.js`)
- **UI**: React 19 + Tailwind CSS built with **Vite** (`src/renderer/`)
- **Local API backend**: Embedded Node.js HTTP server bundled with **esbuild** (`src/server/index.ts`, `src/server/next-shim.ts`, 23 auto-registered REST routes) bound strictly to `127.0.0.1`
- **App database**: Local **SQLite** via Prisma (`prisma/schema.prisma`) stored in `%APPDATA%\Whats-Flow\database\whatsapp.db`
- **WhatsApp gateway**: Bundled **OpenWA** sidecar (`openwa-bundle`) running locally on `127.0.0.1:2785` with its own local SQLite databases
- **AI & integrations**: OpenAI / Gemini / Anthropic / OpenRouter / Ollama / custom OpenAI-compatible endpoints, Deepgram voice transcription, Zoho CRM, Google Calendar webhook, and a standalone license server (`license-server/`).

## 2. End-to-End Workflow
```mermaid
flowchart LR
  UI[Vite + React UI] --> API[Local Node API 127.0.0.1:3000]
  API --> DB[(SQLite: whatsapp.db)]
  API --> Queue[send-queue + anti-ban delays]
  Queue --> OW[OpenWA Sidecar 127.0.0.1:2785]
  OW --> OWDB[(OpenWA SQLite: openwa.sqlite / main.sqlite)]
  OW --> WA[(WhatsApp)]
  WA --> OW -- webhook --> WH[/api/whatsapp/webhook/]
  WH --> UC[process-inbound-webhook use-case]
  UC --> Deb[message-debouncer] --> AI[ai-agent + LLM client]
  AI --> Queue
  UC --> Zoho[Zoho CRM / Calendar]
  Lic[License Server] <--> Electron[Electron Main / Guard]
```

1. **Startup (`electron/main.js`)**: Initializes SQLite in `%APPDATA%\...\database\whatsapp.db` (runs `prisma db push` on first run or version change), spawns the OpenWA sidecar on a free local port (default `2785`), spawns the bundled local API + static UI server on a free local port (default `3000`), and opens the Electron `BrowserWindow`.
2. **Session pairing**: Users pair WhatsApp via QR code or pairing code through `/api/whatsapp/sessions-proxy`.
3. **Outreach & DNC**: Users import CSV/Excel contacts, normalize phone numbers, filter against the DNC list and WhatsApp number checker, render templates, and dispatch messages via `send-queue` with randomized anti-ban delays.
4. **Inbound AI replies**: OpenWA sends inbound events to `http://127.0.0.1:<port>/api/whatsapp/webhook`. `ProcessInboundWebhookUseCase` deduplicates by idempotency key, debounces bursts, transcribes voice notes if configured, and generates AI replies using conversation memory and lead dossiers.
5. **Licensing**: Protected API routes call `requireValidLicense`. Offline signed leases renew online every 24h against `license-server/`.

## 3. File & Folder Structure
| Path | Purpose |
|---|---|
| `index.html`, `vite.config.ts` | Vite entry point and dev proxy (`/api` -> `127.0.0.1:3000`). |
| `src/renderer/` | `main.tsx`, `App.tsx`, `globals.css` — React UI root (previously `src/app/`). |
| `src/server/` | `index.ts` (local `127.0.0.1` HTTP server + static UI + host/origin checks), `next-shim.ts` (Web Request/Response shim for route handlers), `instrumentation.ts` (starts `send-queue` worker), `routes.generated.ts` (auto-generated route table), and `api/**` (23 REST route handlers). |
| `src/components/` | UI views (`WhatsAppAgentTab`, `AiAutoReplySettings`, `AutomationMonitorSection`, `CsvAutomationAgent`, `OpenWaSessionsView`, `LicenseGate`, `groups/*`, etc.). |
| `src/domain/whatsapp/` | Core domain logic: `ai-agent.ts`, `conversation-memory.ts`, `lead-dossier-generator.ts`, `validation.ts`, `types.ts`, gateway port. |
| `src/application/whatsapp/` | `process-inbound-webhook.use-case.ts`. |
| `src/services/` | `whatsapp-service.ts`, `csv-automation-runner.ts`, `send-queue.ts`, `message-debouncer.ts`, `voice-transcription-service.ts`, `calendar-booking-service.ts`, `whatsapp-lead-qualifier.ts`, `zoho-service.ts`. |
| `src/lib/` | `openwa-client.ts`, `llm-client.ts`, `prisma.ts`, `redis.ts` (in-memory fallback), `crypto-vault.ts`, stores (`chat`, `dnc`, `template`), parsers, `phone-formatter.ts`, `license/*`. |
| `src/__tests__/` | 9 Jest test suites (49 tests). |
| `electron/` | `main.js` (app lifecycle, SQLite init, OpenWA & API sidecars, tray, IPC), `preload.js` (`contextBridge`), `updater.js`, `license/*`. |
| `license-server/` | Standalone Node license admin & activation/lease-signing server (`server.js`, `crypto.js`, `store.js`). |
| `prisma/` | `schema.prisma` (SQLite). |
| `scripts/` | `gen-routes.js`, `prepare-backend.js` (esbuild + Vite + Prisma staging to `.stage/backend`), `fetch-openwa.js`, `prepare-openwa-bundle.js`, `protect-build.js`, `generate-license-keypair.js`, `generate-icons.py`, `patch-wwebjs-navigation.js`. |
| `forge.config.js` | Electron Forge packaging (`Setup.exe` via Squirrel, bundling `.stage/backend`, `public`, `prisma`, and `openwa-bundle`). |
| `.github/workflows/build-windows.yml` | GitHub Actions workflow to build the Windows `Setup.exe`. |

## 4. OpenWA Database Options (and Running Entirely on `C:\`)
OpenWA supports two database engines (configured via `DATABASE_TYPE`):
1. **`sqlite` (Zero-config local default — recommended for desktop)**
   - Stores everything in local `.sqlite` files on the user's `C:\` drive.
   - **Already wired in `electron/main.js`**:
     - `DATABASE_TYPE = 'sqlite'`
     - `DATABASE_NAME = %APPDATA%\<app>\openwa-runtime\data\openwa.sqlite`
     - `MAIN_DATABASE_NAME = %APPDATA%\<app>\openwa-runtime\data\main.sqlite`
     - `STORAGE_LOCAL_PATH = %APPDATA%\<app>\openwa-runtime\data\media`
   - Combined with Whats-Flow's own Prisma SQLite DB (`%APPDATA%\<app>\database\whatsapp.db`), **users can install the `.exe` and run 100% locally on their `C:\` drive without Postgres, Docker, or Node.js**.
   - Note: Because Windows `Program Files` / install folders are often read-only for standard users, storing runtime SQLite DBs in `%APPDATA%` (on `C:\Users\<User>\AppData\Roaming\...`) is the right Windows practice and avoids admin-permission failures.
2. **`postgres`**
   - Intended for multi-container/server deployments (`DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USERNAME`, `DATABASE_PASSWORD`, `DATABASE_SSL`). Not needed for a single-user desktop app.

## 5. Security Audit

### Fixed / Improved in this Migration
- **Removed Next.js & server deployment surface**: Eliminated `Dockerfile`, `docker-compose.yml`, `deploy.sh`, `start.sh`, `schema.postgres.prisma`, and hardcoded `esmat_*_2026` Postgres/gateway secrets from `.env.example` and `whatsapp-service.ts`.
- **Removed tracked PII & binary artifacts**: Deleted `contacts_clean.csv`, `contacts_final.csv`, and `WhatsApp-AI-Sales-Agent-Windows.zip` from the working tree (git history still contains prior commits — see action list).
- **Localhost-only API binding + Host/Origin guard**: `src/server/index.ts` binds to `127.0.0.1` and rejects non-local `Host` and `Origin` headers (mitigating DNS rebinding and cross-origin browser requests from malicious tabs).
- **Electron renderer sandbox enabled**: `sandbox: true` is now set alongside `nodeIntegration: false` and `contextIsolation: true` in `electron/main.js`.
- **Default OpenWA API key randomized per launch**: `electron/main.js` now generates a 32-byte `crypto.randomBytes(32).toString('hex')` (`RUNTIME_OPENWA_KEY`) per launch and passes it to both OpenWA and the local API server.
- **License server hardened**: `license-server/server.js` now restricts CORS via `ALLOWED_ORIGINS` (removed `*`), serves the admin UI only on `ADMIN_PATH` (not `/`), uses `TRUST_PROXY` gating for `x-forwarded-for`, adds strict security headers + CSP, validates all license/admin inputs, clamps `durationDays`/`maxSeats`, bounds rate-limit maps, adds a 10-failure / 15-minute admin brute-force lockout, and sanitizes 500 error responses.
- **ASAR packaging & backend integrity**: `forge.config.js` strips `src/`, `scripts/`, `*.md`, `index.html`, and `vite.config.ts` from `app.asar`; `scripts/prepare-backend.js` writes `electron/backend-integrity.json` with the SHA-256 hash of `.stage/backend/server.js`, which `electron/main.js` verifies before spawning the backend.

### Remaining Findings
| Severity | Finding | Location | Recommendation |
|---|---|---|---|
| **High** | **Git history still contains old PII CSVs and default secrets** (`esmat_*_2026`). | `.git` history | Scrub history with `git filter-repo` before distributing or making the repo public, and rotate any real keys. |
| **High** | **Unauthenticated local webhook & notify endpoints**: `/api/whatsapp/webhook` has no shared secret/HMAC check, and `/api/electron/notify` has no token check. Any local process on the machine can trigger fake inbound webhooks (LLM spend) or desktop notifications. | `src/server/api/whatsapp/webhook/route.ts`, `src/server/api/electron/notify/route.ts` | Pass a per-launch random secret from `electron/main.js` to both OpenWA (`WEBHOOK_SECRET`) and the local API server, and verify it on every webhook/notify call. |
| **Medium** | **Vault fallback key**: If creating `.vault-key` fails, `crypto-vault.ts` falls back to a hardcoded string (`wa-agent-default-vault-fallback-2026`) and derives the key with `sha256` instead of a KDF. | `src/lib/crypto-vault.ts` | Fail closed on key-file errors, use `scrypt`/`HKDF`, or migrate to Electron `safeStorage` for OS-backed encryption. |
| **Medium** | **Master license bypass header**: `x-master-license` / `x-license-master-key` bypasses license checks if `isMasterLicenseKey()` matches. | `src/lib/license/guard.ts` | Ensure the master key is never shipped in client bundles and is compared in constant time; rotate/remove `MASTER_LICENSE_KEY_HASH` before production release. |
| **Medium** | **Prompt injection & PII logging**: Inbound WhatsApp messages flow into LLM prompts and CRM/calendar actions; webhook events/errors are logged to `console`. | `src/domain/whatsapp/ai-agent.ts`, `webhook/route.ts` | Add strict tool allowlists, input/output limits, and redact phone numbers/message bodies in logs. |
| **Low** | **OpenWA Chromium `--no-sandbox`** | `electron/main.js` | Keep OpenWA isolated to loopback and avoid running the app elevated as Administrator. |
| **Low** | **Dependency vulnerabilities** | `package.json`, `license-server/package.json` | Run `npm audit` and review outdated transitive dependencies. |

## 6. License, Anti-Crack & Auto-Update Security Audit

### Active Protections
1. **Asymmetric Lease Cryptography (`license-server/crypto.js`, `electron/license/license-manager.js`, `src/lib/license/license-verifier.ts`)**:
   - The private signing key never leaves `license-server`. The `.exe` only embeds the **Ed25519 public key**.
   - Licenses are issued as **24-hour HWID-bound leases** (`<payloadB64>.<ed25519SigB64>`), encrypted at rest with **AES-256-GCM** using a key derived from the machine HWID (`license.dat` in `%APPDATA%\Whats-Flow`).
   - Clock rollback protection compares `Date.now()` against `lastSeenServerTime` and `payload.serverTime` (5-minute tolerance).
2. **Electron Fuses (`forge.config.js`)**:
   - `OnlyLoadAppFromAsar: true` and `EnableEmbeddedAsarIntegrityValidation: true` prevent attackers from dropping modified `.js` files next to `app.asar` or editing `app.asar` without breaking the embedded ASAR integrity hash.
   - `EnableNodeOptionsEnvironmentVariable: false` and `EnableNodeCliInspectArguments: false` block `NODE_OPTIONS` injection and `--inspect` debugger flags on the main binary.
   - `EnableCookieEncryption: true` encrypts Electron cookies.
   - `electron/` runtime JS files are obfuscated via `scripts/protect-build.js` during `packageAfterCopy`, and raw `src/`, `scripts/`, and `*.md` are excluded from `app.asar`.
3. **Backend Bundle Integrity Check (`scripts/prepare-backend.js`, `electron/main.js`)**:
   - Because Electron Fuses protect `app.asar` but **not** `extraResource` files on disk (`resources/backend/server.js`), `prepare-backend.js` writes the SHA-256 of `.stage/backend/server.js` into `electron/backend-integrity.json` inside the fused `app.asar`.
   - At startup in packaged mode, `electron/main.js` hashes `resources/backend/server.js` and refuses to boot if it has been tampered with.
4. **Hardened License Server (`license-server/server.js`)**:
   - `timingSafeBearerMatch` on `ADMIN_API_SECRET`, bounded 60 req/min rate limit on `/api/license/*`, 10-attempt / 15-min lockout on `/api/admin/*`, `ALLOWED_ORIGINS` CORS allowlist (no wildcard `*`), strict `Content-Security-Policy` + `X-Frame-Options: DENY` on `ADMIN_PATH`, and sanitized 500 errors.
5. **Auto-Updater (`electron/updater.js`, `.github/workflows/build-windows.yml`)**:
   - Uses Electron's Squirrel.Windows `autoUpdater` pointed at `https://github.com/<repo>/releases/latest/download` (configured via `electron/update-config.json` or `GITHUB_UPDATES_REPO`).
   - Pushing a `v*` git tag builds `RELEASES`, `*.nupkg`, and `Setup.exe` and attaches them to the GitHub Release.
   - Updates only replace `%LOCALAPPDATA%\whats_flow\app-<ver>`, leaving `%APPDATA%\Whats-Flow\license.dat` and SQLite databases untouched.

### Honest Threat Model & Residual Crack Vectors
No 100% offline client-side Electron/Node app can be mathematically uncrackable if an attacker owns the local OS:
- **`RunAsNode: true` fuse**: Required so `electron/main.js` can spawn `resources/backend/server.js` and OpenWA using `ELECTRON_RUN_AS_NODE=1`. An attacker can launch `whats-flow.exe` with `ELECTRON_RUN_AS_NODE=1` and their own script, though they still cannot modify `app.asar` without tripping ASAR integrity.
- **Binary patching**: A skilled reverser with a hex editor/disassembler can patch `whats-flow.exe` itself to flip Electron Fuse bytes or bypass `verifyBackendIntegrity` / `verifyLeaseToken` in memory.
- **Unsigned `.exe` (no Authenticode certificate)**: Without a Windows EV/OV Code Signing certificate, Windows SmartScreen will warn users, and an attacker can re-sign a tampered `.exe` without breaking OS trust checks.
- **Shared keypair / master hash**: `electron/license/public-key.js` and `src/lib/license/public-key.ts` still hold the repo's initial public key and `MASTER_LICENSE_KEY_HASH`, and `DEFAULT_LICENSE_SERVER_URL` still points to `https://whatsapp-agent-license-server.vercel.app`.

### Recommendations Before Shipping to Paying Customers
1. **Regenerate production license keys**: Run `node scripts/generate-license-keypair.js` before your first release, update `DEFAULT_LICENSE_SERVER_URL` to your self-hosted VPS/Docker URL (with a persistent volume, not ephemeral Vercel disk), and rotate or remove `MASTER_LICENSE_KEY_HASH`.
2. **Set `electron/update-config.json`**: Put `"repo": "<your-github-username>/<your-repo>"` before tagging `v*` so Squirrel auto-updates work.
3. **Sign the Windows installer (Authenticode)**: Add a Windows code-signing certificate in CI / Forge Squirrel config so Windows SmartScreen and Squirrel verify publisher authenticity.
4. **For truly uncrackable enforcement (if needed later)**: Move one high-value step (e.g., AI proxy / template pack / lead-sync API) onto your server and require a valid `leaseToken` on every request—an attacker can patch local UI checks, but cannot forge an Ed25519 signature accepted by your server.
