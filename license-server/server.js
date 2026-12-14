const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { LicenseStore } = require('./store');
const { generateLicenseKey, signLease, timingSafeBearerMatch } = require('./crypto');

// Load .env and .env.keys if present (no external dotenv dependency needed)
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(__dirname, '.env'));
loadEnvFile(path.join(__dirname, '.env.keys'));

const PORT = parseInt(process.env.PORT || '4100', 10);
const ADMIN_SECRET = process.env.ADMIN_API_SECRET || '';
const ADMIN_PATH = (process.env.ADMIN_PATH || '/admin').replace(/\/+$/, '') || '/admin';
const TRUST_PROXY = String(process.env.TRUST_PROXY || '').toLowerCase() === 'true';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const PRIVATE_KEY_PEM = process.env.LICENSE_PRIVATE_KEY_B64
  ? Buffer.from(process.env.LICENSE_PRIVATE_KEY_B64, 'base64').toString('utf8')
  : (process.env.LICENSE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

const store = new LicenseStore(process.env.LICENSE_DATA_DIR || path.join(__dirname, 'data'));

// Bounded in-memory IP rate limiter + admin brute-force lockout
const MAX_BUCKETS = 10_000;
const rateBuckets = new Map();
const adminFailBuckets = new Map();

function pruneMap(map) {
  if (map.size < MAX_BUCKETS) return;
  const now = Date.now();
  for (const [k, v] of map) {
    if (now > (v.resetAt || v.lockedUntil || 0)) map.delete(k);
  }
  if (map.size >= MAX_BUCKETS) map.clear();
}

function isRateLimited(ip, limit = 60, windowMs = 60_000) {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    pruneMap(rateBuckets);
    rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

function isAdminLockedOut(ip) {
  const entry = adminFailBuckets.get(ip);
  if (!entry) return false;
  if (entry.lockedUntil && Date.now() < entry.lockedUntil) return true;
  if (entry.lockedUntil && Date.now() >= entry.lockedUntil) {
    adminFailBuckets.delete(ip);
  }
  return false;
}

function recordAdminFailure(ip) {
  pruneMap(adminFailBuckets);
  const now = Date.now();
  const entry = adminFailBuckets.get(ip) || { count: 0, resetAt: now + 15 * 60_000, lockedUntil: 0 };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 15 * 60_000;
  }
  entry.count += 1;
  if (entry.count >= 10) {
    entry.lockedUntil = now + 15 * 60_000;
  }
  adminFailBuckets.set(ip, entry);
}

function clearAdminFailure(ip) {
  adminFailBuckets.delete(ip);
}

function getClientIp(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) {
    return String(req.headers['x-forwarded-for']).split(',')[0].trim() || 'unknown';
  }
  return String(req.socket?.remoteAddress || 'unknown');
}

function getCorsHeaders(req) {
  const origin = req?.headers?.origin;
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
  };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
  }
  return headers;
}

function sendJson(res, statusCode, body, req = null) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...getCorsHeaders(req),
  });
  res.end(payload);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function computeDaysRemaining(expiresAt) {
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / 86_400_000));
}

async function validateLicenseRecord(record, hwid, { bindIfAvailable = false, deviceName = '', appVersion = '' } = {}) {
  if (!record) {
    return { ok: false, status: 403, code: 'INVALID_KEY', error: 'License key not found.' };
  }
  if (record.status !== 'active') {
    return { ok: false, status: 403, code: 'REVOKED', error: 'This license has been revoked or suspended.' };
  }
  const expiresMs = new Date(record.expiresAt).getTime();
  if (!Number.isFinite(expiresMs) || Date.now() >= expiresMs) {
    return { ok: false, status: 403, code: 'EXPIRED', error: 'Monthly license has expired. Please renew.' };
  }

  const hwids = Array.isArray(record.hwids) ? record.hwids : [];
  const existingSeat = hwids.find((entry) => entry.hwid === hwid);

  if (!existingSeat) {
    if (!bindIfAvailable) {
      return {
        ok: false,
        status: 403,
        code: 'HWID_MISMATCH',
        error: 'This license is not activated on this PC.',
      };
    }
    const maxSeats = record.maxSeats || 1;
    if (hwids.length >= maxSeats) {
      return {
        ok: false,
        status: 403,
        code: 'DEVICE_LIMIT_REACHED',
        error: `License already bound to ${hwids.length}/${maxSeats} PC(s). Deactivate the old PC or contact support for a HWID reset.`,
      };
    }
    const nowIso = new Date().toISOString();
    const updated = await store.update(record.key, (cur) => ({
      ...cur,
      hwids: [
        ...(Array.isArray(cur.hwids) ? cur.hwids : []),
        { hwid, deviceName: deviceName || 'Windows PC', appVersion: appVersion || '', boundAt: nowIso, lastSeenAt: nowIso },
      ],
      lastVerifiedAt: nowIso,
    }));
    return { ok: true, record: updated };
  }

  const nowIso = new Date().toISOString();
  const updated = await store.update(record.key, (cur) => ({
    ...cur,
    hwids: (cur.hwids || []).map((entry) =>
      entry.hwid === hwid
        ? { ...entry, lastSeenAt: nowIso, ...(appVersion ? { appVersion } : {}) }
        : entry
    ),
    lastVerifiedAt: nowIso,
  }));
  return { ok: true, record: updated };
}

const ADMIN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>License Admin Dashboard — Whats-Flow</title>
  <style>
    :root {
      --bg: #071317;
      --panel: #0c1f26;
      --panel-2: #102a33;
      --border: rgba(255,255,255,0.1);
      --text: #f8fafc;
      --muted: #94a3b8;
      --brand: #f05a28;
      --brand-2: #ff8c5a;
      --ok: #10b981;
      --warn: #f59e0b;
      --bad: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: radial-gradient(circle at top right, #133540 0%, var(--bg) 55%);
      color: var(--text); min-height: 100vh; padding: 24px;
    }
    .container { max-width: 1180px; margin: 0 auto; }
    .header {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;
      background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 20px 24px;
      margin-bottom: 20px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 42px; height: 42px; border-radius: 12px;
      background: linear-gradient(135deg, var(--brand), var(--brand-2));
      display: grid; place-items: center; font-weight: 800; font-size: 18px;
    }
    h1 { margin: 0; font-size: 18px; }
    .sub { color: var(--muted); font-size: 12px; margin-top: 3px; }
    .grid { display: grid; grid-template-columns: 360px 1fr; gap: 20px; }
    @media (max-width: 920px) { .grid { grid-template-columns: 1fr; } }
    .card {
      background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 20px;
    }
    .card h2 { margin: 0 0 14px 0; font-size: 15px; }
    label { display: block; font-size: 12px; color: var(--muted); margin: 10px 0 4px; }
    input, select, textarea {
      width: 100%; background: var(--bg); color: var(--text); border: 1px solid var(--border);
      border-radius: 10px; padding: 9px 12px; font-size: 13px; outline: none;
    }
    input:focus, select:focus, textarea:focus { border-color: var(--brand); }
    .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    button {
      border: 0; border-radius: 10px; padding: 9px 14px; font-size: 12px; font-weight: 600;
      cursor: pointer; transition: opacity .15s;
    }
    button:hover { opacity: 0.9; }
    .btn-primary {
      background: linear-gradient(135deg, var(--brand), var(--brand-2)); color: #fff; width: 100%; margin-top: 14px; padding: 11px;
    }
    .btn-sm { padding: 5px 9px; font-size: 11px; border-radius: 7px; }
    .btn-ghost { background: rgba(255,255,255,0.08); color: var(--text); }
    .btn-ok { background: rgba(16,185,129,0.2); color: #34d399; border: 1px solid rgba(16,185,129,0.35); }
    .btn-warn { background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.35); }
    .btn-bad { background: rgba(239,68,68,0.2); color: #f87171; border: 1px solid rgba(239,68,68,0.35); }
    .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px; }
    .stat { background: var(--panel-2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .stat .v { font-size: 22px; font-weight: 700; }
    .stat .k { font-size: 11px; color: var(--muted); }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .b-active { background: rgba(16,185,129,0.18); color: #34d399; }
    .b-expired { background: rgba(245,158,11,0.18); color: #fbbf24; }
    .b-revoked { background: rgba(239,68,68,0.18); color: #f87171; }
    .actions { display: flex; gap: 5px; flex-wrap: wrap; }
    .toast {
      position: fixed; bottom: 20px; right: 20px; background: var(--panel-2); border: 1px solid var(--brand);
      color: var(--text); padding: 12px 16px; border-radius: 12px; font-size: 13px; display: none; z-index: 99;
    }
    .auth-overlay {
      position: fixed; inset: 0; background: rgba(4,10,14,0.9); backdrop-filter: blur(8px);
      display: grid; place-items: center; z-index: 50;
    }
    .auth-box { width: 380px; max-width: 92vw; }
  </style>
</head>
<body>
  <div id="authModal" class="auth-overlay">
    <form id="authForm" class="card auth-box" onsubmit="event.preventDefault(); unlockAdmin();">
      <h2>Admin Sign In</h2>
      <p class="sub">Enter your <span class="mono">ADMIN_API_SECRET</span> to manage monthly licenses.</p>
      <label>Admin Secret</label>
      <input id="secretInput" type="password" placeholder="Paste ADMIN_API_SECRET..." autocomplete="current-password" />
      <button id="unlockBtn" type="submit" class="btn-primary">Unlock Dashboard</button>
      <p id="authErr" style="color:#f87171;font-size:12px;margin-top:8px;"></p>
    </form>
  </div>

  <div class="container">
    <div class="header">
      <div class="brand">
        <div class="logo">WA</div>
        <div>
          <h1>WhatsApp AI Agent — License Manager</h1>
          <div class="sub">Ed25519 HWID-Locked Monthly Subscriptions</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <input id="searchBox" placeholder="Search customer, email, or key..." style="width:240px;" oninput="renderTable()" />
        <button class="btn-ghost" onclick="loadLicenses()">Refresh</button>
        <button class="btn-bad" onclick="logoutAdmin()">Lock</button>
      </div>
    </div>

    <div class="stats">
      <div class="stat"><div class="v" id="stTotal">0</div><div class="k">Total Keys</div></div>
      <div class="stat"><div class="v" id="stActive" style="color:#34d399;">0</div><div class="k">Active</div></div>
      <div class="stat"><div class="v" id="stExpired" style="color:#fbbf24;">0</div><div class="k">Expired</div></div>
      <div class="stat"><div class="v" id="stBound">0</div><div class="k">Bound PCs</div></div>
    </div>

    <div class="grid">
      <div class="card">
        <h2>Generate Monthly License</h2>
        <label>Customer Name</label>
        <input id="cName" placeholder="e.g. Ahmed Logistics LLC" />
        <label>Customer Email / WhatsApp</label>
        <input id="cEmail" placeholder="client@company.com / +2010..." />
        <div class="row2">
          <div>
            <label>Duration (Days)</label>
            <input id="cDays" type="number" value="30" min="1" />
          </div>
          <div>
            <label>Max PCs (Seats)</label>
            <input id="cSeats" type="number" value="1" min="1" max="20" />
          </div>
        </div>
        <label>Plan Tier</label>
        <select id="cPlan">
          <option value="pro-monthly">Pro Monthly (30 Days)</option>
          <option value="agency-monthly">Agency Monthly</option>
          <option value="trial-7d">7-Day Trial</option>
          <option value="annual">Annual VIP</option>
        </select>
        <label>Notes (Optional)</label>
        <input id="cNotes" placeholder="Payment ref / invoice #" />
        <button class="btn-primary" onclick="createLicense()">+ Generate License Key</button>
      </div>

      <div class="card" style="overflow-x:auto;">
        <h2>Issued Licenses</h2>
        <table>
          <thead>
            <tr>
              <th>License Key</th>
              <th>Customer</th>
              <th>Status / Expiry</th>
              <th>HWID Seats</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="licBody"></tbody>
        </table>
      </div>
    </div>
  </div>

  <div id="toast" class="toast"></div>

  <script>
    let licenses = [];
    const getSecret = () => sessionStorage.getItem('wa_admin_secret') || '';

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 3000);
    }

    async function api(path, method = 'GET', body) {
      const res = await fetch(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + getSecret(),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      return data;
    }

    function escHtml(val) {
      return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    async function unlockAdmin() {
      const val = document.getElementById('secretInput').value.trim();
      if (!val) {
        document.getElementById('authErr').textContent = 'Please enter your Admin Secret.';
        return;
      }
      const btn = document.getElementById('unlockBtn');
      btn.disabled = true;
      btn.textContent = 'Unlocking...';
      document.getElementById('authErr').textContent = '';
      sessionStorage.setItem('wa_admin_secret', val);
      try {
        await loadLicenses();
        document.getElementById('authModal').style.display = 'none';
      } catch (e) {
        sessionStorage.removeItem('wa_admin_secret');
        document.getElementById('authErr').textContent = e.message || 'Sign in failed';
      } finally {
        btn.disabled = false;
        btn.textContent = 'Unlock Dashboard';
      }
    }

    function logoutAdmin() {
      sessionStorage.removeItem('wa_admin_secret');
      location.reload();
    }

    async function loadLicenses() {
      const data = await api('/api/admin/licenses');
      licenses = data.licenses || [];
      renderTable();
    }

    async function createLicense() {
      try {
        const res = await api('/api/admin/licenses', 'POST', {
          customerName: document.getElementById('cName').value.trim() || 'Customer',
          customerEmail: document.getElementById('cEmail').value.trim(),
          durationDays: Number(document.getElementById('cDays').value || 30),
          maxSeats: Number(document.getElementById('cSeats').value || 1),
          plan: document.getElementById('cPlan').value,
          notes: document.getElementById('cNotes').value.trim(),
        });
        await navigator.clipboard?.writeText(res.license.key).catch(() => {});
        showToast('Created & copied: ' + res.license.key);
        document.getElementById('cName').value = '';
        document.getElementById('cEmail').value = '';
        document.getElementById('cNotes').value = '';
        await loadLicenses();
      } catch (e) { alert(e.message); }
    }

    async function extendKey(key, days) {
      await api('/api/admin/licenses/' + encodeURIComponent(key) + '/extend', 'POST', { days });
      showToast('Extended ' + key + ' by +' + days + ' days');
      await loadLicenses();
    }

    async function toggleRevoke(key, currentlyActive) {
      const ep = currentlyActive ? 'revoke' : 'reactivate';
      await api('/api/admin/licenses/' + encodeURIComponent(key) + '/' + ep, 'POST', {});
      showToast((currentlyActive ? 'Revoked ' : 'Reactivated ') + key);
      await loadLicenses();
    }

    async function resetHwid(key) {
      if (!confirm('Unbind all PCs from ' + key + '?')) return;
      await api('/api/admin/licenses/' + encodeURIComponent(key) + '/reset-hwid', 'POST', {});
      showToast('HWID reset for ' + key);
      await loadLicenses();
    }

    async function deleteKey(key) {
      if (!confirm('Permanently delete license ' + key + '?')) return;
      await api('/api/admin/licenses/' + encodeURIComponent(key), 'DELETE');
      showToast('Deleted ' + key);
      await loadLicenses();
    }

    function copyKey(key) {
      navigator.clipboard?.writeText(key);
      showToast('Copied ' + key);
    }

    document.getElementById('licBody').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const key = btn.dataset.key;
      if (!key) return;
      if (action === 'copy') copyKey(key);
      else if (action === 'extend') extendKey(key, 30).catch((e) => alert(e.message));
      else if (action === 'reset-hwid') resetHwid(key).catch((e) => alert(e.message));
      else if (action === 'toggle-revoke') toggleRevoke(key, btn.dataset.active === 'true').catch((e) => alert(e.message));
      else if (action === 'delete') deleteKey(key).catch((e) => alert(e.message));
    });

    function renderTable() {
      const q = (document.getElementById('searchBox').value || '').toLowerCase();
      const now = Date.now();
      let activeCount = 0, expiredCount = 0, boundCount = 0;

      const filtered = licenses.filter((l) => {
        const expMs = new Date(l.expiresAt).getTime();
        const isExp = expMs <= now;
        if (l.status === 'active' && !isExp) activeCount++;
        if (isExp) expiredCount++;
        boundCount += (l.hwids || []).length;
        return !q || [l.key, l.customerName, l.customerEmail, l.notes].some((f) => (f || '').toLowerCase().includes(q));
      });

      document.getElementById('stTotal').textContent = licenses.length;
      document.getElementById('stActive').textContent = activeCount;
      document.getElementById('stExpired').textContent = expiredCount;
      document.getElementById('stBound').textContent = boundCount;

      const tbody = document.getElementById('licBody');
      tbody.innerHTML = filtered.map((l) => {
        const expMs = new Date(l.expiresAt).getTime();
        const isExpired = expMs <= now;
        const daysLeft = Math.max(0, Math.ceil((expMs - now) / 86400000));
        const badgeClass = l.status !== 'active' ? 'b-revoked' : (isExpired ? 'b-expired' : 'b-active');
        const badgeText = l.status !== 'active' ? 'REVOKED' : (isExpired ? 'EXPIRED' : daysLeft + 'd left');
        const seats = (l.hwids || []).length + ' / ' + (l.maxSeats || 1);
        const hwidPreview = (l.hwids || []).map((h) => h.hwid.slice(0, 10) + '...').join(', ') || 'Unbound';
        const safeKey = escHtml(l.key);
        const isActive = l.status === 'active';
        return '<tr>' +
          '<td><div class="mono" style="font-weight:700;">' + safeKey + '</div>' +
          '<div class="sub">' + escHtml(l.plan || 'pro-monthly') + '</div></td>' +
          '<td><div>' + escHtml(l.customerName || '-') + '</div><div class="sub">' + escHtml(l.customerEmail || '') + '</div></td>' +
          '<td><span class="badge ' + badgeClass + '">' + badgeText + '</span><div class="sub">' + escHtml(String(l.expiresAt || '').slice(0, 10)) + '</div></td>' +
          '<td><div>' + seats + '</div><div class="sub mono">' + escHtml(hwidPreview) + '</div></td>' +
          '<td><div class="actions">' +
            '<button class="btn-sm btn-ghost" data-action="copy" data-key="' + safeKey + '">Copy</button>' +
            '<button class="btn-sm btn-ok" data-action="extend" data-key="' + safeKey + '">+30d</button>' +
            '<button class="btn-sm btn-warn" data-action="reset-hwid" data-key="' + safeKey + '">Reset HWID</button>' +
            '<button class="btn-sm ' + (isActive ? 'btn-bad' : 'btn-ok') + '" data-action="toggle-revoke" data-key="' + safeKey + '" data-active="' + isActive + '">' + (isActive ? 'Revoke' : 'Restore') + '</button>' +
            '<button class="btn-sm btn-ghost" data-action="delete" data-key="' + safeKey + '">Delete</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');
    }

    if (getSecret()) {
      loadLicenses().then(() => {
        document.getElementById('authModal').style.display = 'none';
      }).catch(() => {});
    }
  </script>
</body>
</html>`;

async function handleRequest(req, res) {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {}, req);
  }

  const clientIp = getClientIp(req);

  try {
    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, { ok: true, service: 'whats-flow-license-server', serverTime: Date.now() }, req);
    }

    if (req.method === 'GET' && pathname === ADMIN_PATH) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
        'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      });
      return res.end(ADMIN_HTML);
    }

    // ---- Public Client Endpoints ----
    if (pathname.startsWith('/api/license/')) {
      if (isRateLimited(clientIp, 60, 60_000)) {
        return sendJson(res, 429, { success: false, code: 'RATE_LIMITED', error: 'Too many requests.' }, req);
      }
      if (!PRIVATE_KEY_PEM) {
        return sendJson(res, 500, { success: false, code: 'SERVER_MISCONFIGURED', error: 'Signing key not configured.' }, req);
      }
      const body = await readJsonBody(req);
      const licenseKey = String(body.licenseKey || '').trim().toUpperCase().slice(0, 64);
      const hwid = String(body.hwid || '').trim().slice(0, 128);

      if (!licenseKey || !hwid || !/^[A-Z0-9-]{6,64}$/.test(licenseKey) || !/^[a-zA-Z0-9_-]{8,128}$/.test(hwid)) {
        return sendJson(res, 400, { success: false, code: 'BAD_REQUEST', error: 'Valid licenseKey and hwid are required.' }, req);
      }

      if (req.method === 'POST' && pathname === '/api/license/activate') {
        const record = await store.get(licenseKey);
        const check = await validateLicenseRecord(record, hwid, {
          bindIfAvailable: true,
          deviceName: String(body.deviceName || '').slice(0, 100),
          appVersion: String(body.appVersion || '').slice(0, 32),
        });
        if (!check.ok) {
          return sendJson(res, check.status, { success: false, code: check.code, error: check.error }, req);
        }
        const leaseToken = signLease(check.record, hwid, PRIVATE_KEY_PEM);
        return sendJson(res, 200, {
          success: true,
          leaseToken,
          serverTime: Date.now(),
          license: {
            plan: check.record.plan,
            customerName: check.record.customerName,
            expiresAt: check.record.expiresAt,
            daysRemaining: computeDaysRemaining(check.record.expiresAt),
            maxSeats: check.record.maxSeats,
          },
        }, req);
      }

      if (req.method === 'POST' && pathname === '/api/license/verify') {
        const record = await store.get(licenseKey);
        const check = await validateLicenseRecord(record, hwid, {
          bindIfAvailable: false,
          appVersion: String(body.appVersion || '').slice(0, 32),
        });
        if (!check.ok) {
          return sendJson(res, check.status, { success: false, code: check.code, error: check.error }, req);
        }
        const leaseToken = signLease(check.record, hwid, PRIVATE_KEY_PEM);
        return sendJson(res, 200, {
          success: true,
          leaseToken,
          serverTime: Date.now(),
          license: {
            plan: check.record.plan,
            customerName: check.record.customerName,
            expiresAt: check.record.expiresAt,
            daysRemaining: computeDaysRemaining(check.record.expiresAt),
            maxSeats: check.record.maxSeats,
          },
        }, req);
      }

      if (req.method === 'POST' && pathname === '/api/license/deactivate') {
        const record = await store.get(licenseKey);
        if (!record) {
          return sendJson(res, 404, { success: false, code: 'INVALID_KEY', error: 'License key not found.' }, req);
        }
        await store.update(licenseKey, (cur) => ({
          ...cur,
          hwids: (cur.hwids || []).filter((entry) => entry.hwid !== hwid),
        }));
        return sendJson(res, 200, { success: true, message: 'Device unbound from license.' }, req);
      }
    }

    // ---- Admin Endpoints ----
    if (pathname.startsWith('/api/admin/')) {
      if (isAdminLockedOut(clientIp)) {
        return sendJson(res, 429, { success: false, error: 'Too many failed admin attempts. Try again later.' }, req);
      }
      if (!ADMIN_SECRET || !timingSafeBearerMatch(req.headers.authorization || '', ADMIN_SECRET)) {
        recordAdminFailure(clientIp);
        return sendJson(res, 401, { success: false, error: 'Unauthorized' }, req);
      }
      clearAdminFailure(clientIp);

      if (req.method === 'GET' && pathname === '/api/admin/licenses') {
        return sendJson(res, 200, { success: true, licenses: await store.list() }, req);
      }

      if (req.method === 'POST' && pathname === '/api/admin/licenses') {
        const body = await readJsonBody(req);
        const durationDays = Math.min(3650, Math.max(1, Math.floor(Number(body.durationDays || 30) || 30)));
        const maxSeats = Math.min(100, Math.max(1, Math.floor(Number(body.maxSeats || 1) || 1)));
        const key = body.customKey ? String(body.customKey).trim().toUpperCase().slice(0, 64) : generateLicenseKey();
        if (!/^[A-Z0-9-]{6,64}$/.test(key)) {
          return sendJson(res, 400, { success: false, error: 'Invalid license key format.' }, req);
        }
        const now = new Date();
        const expiresAt = new Date(now.getTime() + durationDays * 86_400_000).toISOString();

        const created = await store.create({
          key,
          customerName: String(body.customerName || 'Customer').slice(0, 120),
          customerEmail: String(body.customerEmail || '').slice(0, 160),
          plan: String(body.plan || 'pro-monthly').slice(0, 64),
          status: 'active',
          maxSeats,
          hwids: [],
          notes: String(body.notes || '').slice(0, 500),
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          expiresAt,
        });
        return sendJson(res, 201, { success: true, license: created }, req);
      }

      const delMatch = pathname.match(/^\/api\/admin\/licenses\/([^/]+)$/);
      if (req.method === 'DELETE' && delMatch) {
        const key = decodeURIComponent(delMatch[1]).toUpperCase();
        const deleted = await store.delete(key);
        if (!deleted) {
          return sendJson(res, 404, { success: false, error: 'License key not found.' }, req);
        }
        return sendJson(res, 200, { success: true, deleted: key }, req);
      }

      const match = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/(extend|revoke|reactivate|reset-hwid)$/);
      if (req.method === 'POST' && match) {
        const key = decodeURIComponent(match[1]).toUpperCase();
        const action = match[2];
        const existing = await store.get(key);
        if (!existing) {
          return sendJson(res, 404, { success: false, error: 'License key not found.' }, req);
        }
        const body = await readJsonBody(req);

        let updated;
        if (action === 'extend') {
          const days = Math.min(3650, Math.max(1, Math.floor(Number(body.days || 30) || 30)));
          const baseMs = Math.max(Date.now(), new Date(existing.expiresAt).getTime());
          updated = await store.update(key, {
            expiresAt: new Date(baseMs + days * 86_400_000).toISOString(),
            status: 'active',
          });
        } else if (action === 'revoke') {
          updated = await store.update(key, { status: 'revoked' });
        } else if (action === 'reactivate') {
          updated = await store.update(key, { status: 'active' });
        } else if (action === 'reset-hwid') {
          updated = await store.update(key, { hwids: [] });
        }

        return sendJson(res, 200, { success: true, license: updated }, req);
      }
    }

    return sendJson(res, 404, { success: false, error: 'Not found' }, req);
  } catch (err) {
    console.error('[LicenseServer] Request error:', err);
    return sendJson(res, 500, { success: false, error: 'Internal server error' }, req);
  }
}

const server = http.createServer(handleRequest);

if (require.main === module) {
  if (!PRIVATE_KEY_PEM) {
    console.warn('[LicenseServer] WARNING: LICENSE_PRIVATE_KEY_B64 is not set. Run `npm run keygen` first.');
  }
  if (!ADMIN_SECRET) {
    console.warn('[LicenseServer] WARNING: ADMIN_API_SECRET is not set. Admin endpoints will reject all requests.');
  }
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[LicenseServer] Running on http://0.0.0.0:${PORT} (Admin UI: http://localhost:${PORT}${ADMIN_PATH})`);
  });
}

module.exports = { server, store, handleRequest };
