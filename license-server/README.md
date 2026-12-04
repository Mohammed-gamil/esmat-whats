# Self-Hosted License Server (WhatsApp AI Sales Agent)

Standalone, zero-dependency Node.js license server with Ed25519 cryptographic lease signing, HWID machine binding, monthly expiration enforcement, and a built-in Admin Dashboard (`/admin`).

## 1. Generate Your Ed25519 Keypair (Once Before Shipping)

From the root repo directory:

```bash
node scripts/generate-license-keypair.js
```

This creates:
- `license-server/.env.keys` (`LICENSE_PRIVATE_KEY_B64` + `ADMIN_API_SECRET`) — **keep private on your server!**
- `electron/license/public-key.js` & `src/lib/license/public-key.ts` — embedded inside the desktop `.exe`.

## 2. Run Locally or Deploy (VPS / Docker / Railway / Render / Fly.io)

### Local / Node.js
```bash
cd license-server
npm start
# Open http://localhost:4100/admin
```

### Docker
```bash
cd license-server
docker build -t wa-license-server .
docker run -d -p 4100:4100 \
  --env-file .env.keys \
  -v $(pwd)/data:/app/data \
  --name wa-license-server wa-license-server
```

## 3. Point the Desktop App to Your Production Server

Set `LICENSE_SERVER_URL=https://license.yourdomain.com` before running `npm run desktop:make:win` (or edit `DEFAULT_LICENSE_SERVER_URL` in `electron/license/public-key.js` and `src/lib/license/public-key.ts`).
