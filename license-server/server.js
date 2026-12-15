const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { LicenseStore } = require('./store');
const {
  PLAN_DEFAULTS,
  resolveEntitlements,
  generateLicenseKey,
  signLease,
  timingSafeBearerMatch,
} = require('./crypto');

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

function computeTelemetrySummary(bucket) {
  const campaignsStarted = bucket.campaignsStarted || 0;
  const stopEvents = bucket.stopEventsCount || 0;
  const aiReplies = bucket.aiRepliesSent || 0;
  const aiFrictionEvents =
    (bucket.aiNegativeSentiments || 0) +
    (bucket.aiOptOuts || 0) +
    (bucket.aiHandoverRequests || 0) +
    (bucket.aiManualTakeovers || 0);
  const groupExtractions = bucket.groupExtractionsCount || 0;

  const countriesEntries = Object.entries(bucket.countries || {}).sort((a, b) => b[1] - a[1]);
  const hourEntries = Object.entries(bucket.stopHourHistogram || {}).sort((a, b) => b[1] - a[1]);

  return {
    ...bucket,
    avgVariationsPerCampaign: campaignsStarted > 0 ? Number(((bucket.variationsSum || 0) / campaignsStarted).toFixed(2)) : 0,
    avgStopAtMessage: stopEvents > 0 ? Number(((bucket.stopAtIndexSum || 0) / stopEvents).toFixed(1)) : 0,
    peakStopHour: hourEntries[0] ? `${hourEntries[0][0]}:00` : '-',
    distinctCountriesCount: countriesEntries.filter(([iso]) => iso !== 'UNKNOWN').length,
    topCountries: countriesEntries.slice(0, 12).map(([iso, count]) => ({ iso, count })),
    aiFrictionEvents,
    aiFrictionRatePct: aiReplies > 0 ? Number(((aiFrictionEvents / aiReplies) * 100).toFixed(1)) : 0,
    avgMembersPerExtraction: groupExtractions > 0 ? Number(((bucket.groupMembersExtractedTotal || 0) / groupExtractions).toFixed(1)) : 0,
  };
}

async function validateLicenseRecord(
  record,
  hwid,
  { bindIfAvailable = false, deviceName = '', appVersion = '', termsVersionAccepted = '' } = {}
) {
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
  const nowIso = new Date().toISOString();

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
    const updated = await store.update(record.key, (cur) => ({
      ...cur,
      hwids: [
        ...(Array.isArray(cur.hwids) ? cur.hwids : []),
        { hwid, deviceName: deviceName || 'Windows PC', appVersion: appVersion || '', boundAt: nowIso, lastSeenAt: nowIso },
      ],
      ...(termsVersionAccepted
        ? { termsVersionAccepted, termsAcceptedAt: cur.termsAcceptedAt || nowIso }
        : {}),
      lastVerifiedAt: nowIso,
    }));
    return { ok: true, record: updated };
  }

  const updated = await store.update(record.key, (cur) => ({
    ...cur,
    hwids: (cur.hwids || []).map((entry) =>
      entry.hwid === hwid
        ? { ...entry, lastSeenAt: nowIso, ...(appVersion ? { appVersion } : {}) }
        : entry
    ),
    ...(termsVersionAccepted
      ? { termsVersionAccepted, termsAcceptedAt: cur.termsAcceptedAt || nowIso }
      : {}),
    lastVerifiedAt: nowIso,
  }));
  return { ok: true, record: updated };
}

const ADMIN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>WhatsApp Agent — License & Telemetry Admin</title>
  <style>
    :root {
      --bg: #0b141a;
      --panel: #111b21;
      --panel-2: #202c33;
      --border: #2a3942;
      --text: #e9edef;
      --muted: #8696a0;
      --green: #25d366;
      --teal: #00a884;
      --warn: #f59e0b;
      --bad: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      background: var(--bg); color: var(--text); min-height: 100vh; padding: 20px;
    }
    .container { max-width: 1280px; margin: 0 auto; }
    .header {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;
      background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 16px 20px;
      margin-bottom: 16px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 40px; height: 40px; border-radius: 12px; background: var(--green); color: #111b21;
      display: grid; place-items: center; font-weight: 800; font-size: 16px;
    }
    h1 { margin: 0; font-size: 17px; }
    .sub { color: var(--muted); font-size: 12px; margin-top: 2px; }
    .tabs { display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap; }
    .tab-btn {
      background: var(--panel); color: var(--muted); border: 1px solid var(--border);
      padding: 8px 14px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .tab-btn.active { background: var(--green); color: #111b21; border-color: var(--green); }
    .grid { display: grid; grid-template-columns: 350px 1fr; gap: 16px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    @media (max-width: 960px) { .grid, .grid-2 { grid-template-columns: 1fr; } }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 18px; }
    .card h2 { margin: 0 0 12px 0; font-size: 14px; }
    label { display: block; font-size: 11px; color: var(--muted); margin: 10px 0 4px; }
    input, select, textarea {
      width: 100%; background: var(--bg); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 8px 10px; font-size: 13px; outline: none;
    }
    input:focus, select:focus, textarea:focus { border-color: var(--teal); }
    .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    button { border: 0; border-radius: 8px; padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .btn-primary { background: var(--green); color: #111b21; width: 100%; margin-top: 14px; padding: 10px; border-radius: 999px; }
    .btn-sm { padding: 4px 8px; font-size: 11px; border-radius: 6px; }
    .btn-ghost { background: var(--panel-2); color: var(--text); border: 1px solid var(--border); }
    .btn-ok { background: rgba(37,211,102,0.16); color: #25d366; border: 1px solid rgba(37,211,102,0.35); }
    .btn-warn { background: rgba(245,158,11,0.16); color: #fbbf24; border: 1px solid rgba(245,158,11,0.35); }
    .btn-bad { background: rgba(239,68,68,0.16); color: #f87171; border: 1px solid rgba(239,68,68,0.35); }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .stat { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
    .stat .v { font-size: 21px; font-weight: 700; }
    .stat .k { font-size: 11px; color: var(--muted); margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .b-active { background: rgba(37,211,102,0.16); color: #25d366; }
    .b-expired { background: rgba(245,158,11,0.16); color: #fbbf24; }
    .b-revoked { background: rgba(239,68,68,0.16); color: #f87171; }
    .actions { display: flex; gap: 5px; flex-wrap: wrap; }
    .pill { display: inline-block; padding: 3px 8px; border-radius: 6px; background: var(--panel-2); border: 1px solid var(--border); font-size: 11px; margin: 2px; }
    .toast {
      position: fixed; bottom: 20px; right: 20px; background: var(--panel-2); border: 1px solid var(--green);
      color: var(--text); padding: 10px 16px; border-radius: 10px; font-size: 12px; display: none; z-index: 99;
    }
    .overlay {
      position: fixed; inset: 0; background: rgba(7,12,15,0.88);
      display: grid; place-items: center; z-index: 50;
    }
    .modal-box { width: 400px; max-width: 92vw; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div id="authModal" class="overlay">
    <form id="authForm" class="card modal-box">
      <h2>Admin Sign In</h2>
      <p class="sub">Enter your <span class="mono">ADMIN_API_SECRET</span> to manage licenses, limits, telemetry, and updates.</p>
      <label>Admin Secret</label>
      <input id="secretInput" type="password" placeholder="Paste ADMIN_API_SECRET..." autocomplete="current-password" />
      <button id="unlockBtn" type="submit" class="btn-primary">Unlock Dashboard</button>
      <p id="authErr" style="color:#f87171;font-size:12px;margin-top:8px;"></p>
    </form>
  </div>

  <div id="limitsModal" class="overlay hidden">
    <form id="limitsForm" class="card modal-box">
      <h2>Edit Dynamic License Limits</h2>
      <p class="sub mono" id="limKeyLabel"></p>
      <div class="row2">
        <div>
          <label>Max WhatsApp Sessions</label>
          <input id="limSessions" type="number" min="1" max="100" />
        </div>
        <div>
          <label>Max Messages / Day</label>
          <input id="limMsgsDay" type="number" min="1" max="100000" />
        </div>
      </div>
      <div class="row2">
        <div>
          <label>Max PCs (HWID Seats)</label>
          <input id="limSeats" type="number" min="1" max="50" />
        </div>
        <div>
          <label>AI Auto-Reply Allowed</label>
          <select id="limAi">
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </div>
      </div>
      <label>Group Suite Allowed</label>
      <select id="limGroups">
        <option value="true">Enabled</option>
        <option value="false">Disabled</option>
      </select>
      <div style="display:flex;gap:8px;margin-top:14px;">
        <button type="button" id="cancelLimitsBtn" class="btn-ghost" style="flex:1;">Cancel</button>
        <button type="submit" class="btn-ok" style="flex:1;">Save Limits</button>
      </div>
    </form>
  </div>

  <div class="container">
    <div class="header">
      <div class="brand">
        <div class="logo">WA</div>
        <div>
          <h1>WhatsApp Automation — Commercial Control Plane</h1>
          <div class="sub">Dynamic Entitlements, Behavioral Telemetry (Zero-PII) &amp; App Releases</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <input id="searchBox" placeholder="Search customer, email, or key..." style="width:230px;" />
        <button id="refreshAllBtn" class="btn-ghost">Refresh</button>
        <button id="logoutBtn" class="btn-bad">Lock</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn active" data-tab="licenses">Licenses &amp; Dynamic Limits</button>
      <button class="tab-btn" data-tab="telemetry">Behavioral Telemetry (Zero-PII)</button>
      <button class="tab-btn" data-tab="releases">App Updates &amp; Force-Update</button>
    </div>

    <!-- TAB 1: LICENSES -->
    <div id="tab-licenses">
      <div class="stats">
        <div class="stat"><div class="v" id="stTotal">0</div><div class="k">Total Keys</div></div>
        <div class="stat"><div class="v" id="stActive" style="color:#25d366;">0</div><div class="k">Active</div></div>
        <div class="stat"><div class="v" id="stExpired" style="color:#fbbf24;">0</div><div class="k">Expired</div></div>
        <div class="stat"><div class="v" id="stBound">0</div><div class="k">Bound PCs</div></div>
      </div>

      <div class="grid">
        <form id="createForm" class="card">
          <h2>Generate Monthly License</h2>
          <label>Customer Name</label>
          <input id="cName" placeholder="e.g. Horizon Trading LLC" />
          <label>Customer Email / WhatsApp</label>
          <input id="cEmail" placeholder="client@company.com / +2010..." />
          <label>Plan Tier Preset</label>
          <select id="cPlan">
            <option value="pro-monthly">Pro Monthly (3 Sessions, 500/day)</option>
            <option value="starter-monthly">Starter Monthly (1 Session, 150/day)</option>
            <option value="agency-monthly">Agency Monthly (10 Sessions, 2500/day)</option>
            <option value="trial-7d">7-Day Trial (1 Session, 50/day)</option>
            <option value="annual">Annual VIP (5 Sessions, 1500/day)</option>
          </select>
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
          <div class="row2">
            <div>
              <label>Max WA Sessions</label>
              <input id="cMaxSessions" type="number" value="3" min="1" max="100" />
            </div>
            <div>
              <label>Max Messages / Day</label>
              <input id="cMaxMsgs" type="number" value="500" min="1" max="100000" />
            </div>
          </div>
          <label>Notes (Optional)</label>
          <input id="cNotes" placeholder="Payment ref / invoice #" />
          <button type="submit" class="btn-primary">+ Generate License Key</button>
        </form>

        <div class="card" style="overflow-x:auto;">
          <h2>Issued Licenses &amp; Live Limits</h2>
          <table>
            <thead>
              <tr>
                <th>License Key</th>
                <th>Customer &amp; Terms</th>
                <th>Limits (Live)</th>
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

    <!-- TAB 2: BEHAVIORAL TELEMETRY -->
    <div id="tab-telemetry" class="hidden">
      <div class="stats">
        <div class="stat"><div class="v" id="tmMsgsSent">0</div><div class="k">Messages Sent</div></div>
        <div class="stat"><div class="v" id="tmContacts">0</div><div class="k">Unique Contacts (Hashed)</div></div>
        <div class="stat"><div class="v" id="tmCountries">0</div><div class="k">Countries Reached</div></div>
        <div class="stat"><div class="v" id="tmAvgVars">0</div><div class="k">Avg Variations / Campaign</div></div>
        <div class="stat"><div class="v" id="tmAvgStop">0</div><div class="k">Avg Msg # When Stopped</div></div>
        <div class="stat"><div class="v" id="tmAiHate" style="color:#fbbf24;">0%</div><div class="k">AI Friction / Hate Rate</div></div>
        <div class="stat"><div class="v" id="tmGroupEx">0</div><div class="k">Group Extractions</div></div>
        <div class="stat"><div class="v" id="tmLimitHits" style="color:#25d366;">0</div><div class="k">Quota Limit Hits (Upsell)</div></div>
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <h2>Campaign Stop Behavior &amp; Variations</h2>
          <div id="tmStopDetail" class="sub">No campaign stop telemetry yet.</div>
        </div>
        <div class="card">
          <h2>AI Satisfaction / Hate Signals &amp; Group Usage</h2>
          <div id="tmAiDetail" class="sub">No AI/Group telemetry yet.</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <h2>Countries Contacted (ISO-2 Prefix Only — Zero Numbers Stored)</h2>
        <div id="tmCountryList" class="sub">No country data yet.</div>
      </div>

      <div class="card" style="overflow-x:auto;">
        <h2>Per-Customer Behavioral Breakdown</h2>
        <table>
          <thead>
            <tr>
              <th>Customer / Key</th>
              <th>Msgs / Contacts</th>
              <th>Countries</th>
              <th>Avg Vars</th>
              <th>Stop Point (Avg / Peak)</th>
              <th>AI Friction</th>
              <th>Group Extractions</th>
              <th>Upsell Hits</th>
            </tr>
          </thead>
          <tbody id="tmBody"></tbody>
        </table>
      </div>
    </div>

    <!-- TAB 3: APP RELEASES -->
    <div id="tab-releases" class="hidden">
      <form id="releaseForm" class="card" style="max-width:640px;">
        <h2>Publish Windows App Update Manifest</h2>
        <p class="sub">Desktop clients check this manifest automatically on startup and every 4 hours.</p>
        <div class="row2">
          <div>
            <label>Latest Version (Semver)</label>
            <input id="rLatest" placeholder="1.2.0" />
          </div>
          <div>
            <label>Minimum Required Version (Force Update Below)</label>
            <input id="rMin" placeholder="1.0.0" />
          </div>
        </div>
        <label>Installer Download URL (GitHub Release / R2 Setup.exe)</label>
        <input id="rUrl" type="url" placeholder="https://github.com/.../releases/download/v1.2.0/Setup.exe" />
        <label>SHA-256 Checksum (Optional, recommended)</label>
        <input id="rSha" class="mono" placeholder="64-char hex sha256..." />
        <label>Release Notes</label>
        <textarea id="rNotes" rows="3" placeholder="What changed in this release..."></textarea>
        <button type="submit" class="btn-primary">Save Release Manifest</button>
      </form>
    </div>
  </div>

  <div id="toast" class="toast"></div>

  <script>
    let licenses = [];
    let telemetryData = null;
    let editingLimitsKey = '';

    const PLAN_PRESETS = {
      'starter-monthly': { maxSessions: 1, maxMessagesPerDay: 150 },
      'pro-monthly': { maxSessions: 3, maxMessagesPerDay: 500 },
      'agency-monthly': { maxSessions: 10, maxMessagesPerDay: 2500 },
      'trial-7d': { maxSessions: 1, maxMessagesPerDay: 50 },
      annual: { maxSessions: 5, maxMessagesPerDay: 1500 },
    };

    const getSecret = () => sessionStorage.getItem('wa_admin_secret') || '';

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 3000);
    }

    function escHtml(val) {
      return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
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

    async function refreshAll() {
      await Promise.all([loadLicenses(), loadTelemetry(), loadReleases()]);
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
        await refreshAll();
        document.getElementById('authModal').classList.add('hidden');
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

    async function loadTelemetry() {
      const data = await api('/api/admin/telemetry');
      telemetryData = data;
      renderTelemetry();
    }

    async function loadReleases() {
      const data = await api('/api/admin/releases');
      const r = data.release || {};
      document.getElementById('rLatest').value = r.latestVersion || '1.1.0';
      document.getElementById('rMin').value = r.minRequiredVersion || '1.0.0';
      document.getElementById('rUrl').value = r.downloadUrl || '';
      document.getElementById('rSha').value = r.sha256 || '';
      document.getElementById('rNotes').value = r.releaseNotes || '';
    }

    function openLimitsModal(key) {
      const lic = licenses.find((l) => l.key === key);
      if (!lic) return;
      editingLimitsKey = key;
      const ent = lic.entitlements || {};
      document.getElementById('limKeyLabel').textContent = key + ' — ' + (lic.customerName || '');
      document.getElementById('limSessions').value = ent.maxSessions || 3;
      document.getElementById('limMsgsDay').value = ent.maxMessagesPerDay || 500;
      document.getElementById('limSeats').value = lic.maxSeats || 1;
      document.getElementById('limAi').value = String(ent.allowAiAutoReply !== false);
      document.getElementById('limGroups').value = String(ent.allowGroupSuite !== false);
      document.getElementById('limitsModal').classList.remove('hidden');
    }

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

      document.getElementById('licBody').innerHTML = filtered.map((l) => {
        const expMs = new Date(l.expiresAt).getTime();
        const isExpired = expMs <= now;
        const daysLeft = Math.max(0, Math.ceil((expMs - now) / 86400000));
        const badgeClass = l.status !== 'active' ? 'b-revoked' : (isExpired ? 'b-expired' : 'b-active');
        const badgeText = l.status !== 'active' ? 'REVOKED' : (isExpired ? 'EXPIRED' : daysLeft + 'd left');
        const seats = (l.hwids || []).length + ' / ' + (l.maxSeats || 1);
        const hwidPreview = (l.hwids || []).map((h) => h.hwid.slice(0, 10) + '...').join(', ') || 'Unbound';
        const safeKey = escHtml(l.key);
        const isActive = l.status === 'active';
        const ent = l.entitlements || {};
        const termsText = l.termsVersionAccepted ? 'Terms v' + l.termsVersionAccepted : 'Terms pending';
        return '<tr>' +
          '<td><div class="mono" style="font-weight:700;">' + safeKey + '</div>' +
          '<div class="sub">' + escHtml(l.plan || 'pro-monthly') + '</div></td>' +
          '<td><div>' + escHtml(l.customerName || '-') + '</div><div class="sub">' + escHtml(l.customerEmail || '') + ' • ' + escHtml(termsText) + '</div></td>' +
          '<td><div class="mono">' + (ent.maxSessions || 1) + ' sess • ' + (ent.maxMessagesPerDay || 150) + '/day</div>' +
          '<div class="sub">' + (ent.allowAiAutoReply !== false ? 'AI On' : 'AI Off') + ' • ' + (ent.allowGroupSuite !== false ? 'Groups On' : 'Groups Off') + '</div></td>' +
          '<td><span class="badge ' + badgeClass + '">' + badgeText + '</span><div class="sub">' + escHtml(String(l.expiresAt || '').slice(0, 10)) + '</div></td>' +
          '<td><div>' + seats + '</div><div class="sub mono">' + escHtml(hwidPreview) + '</div></td>' +
          '<td><div class="actions">' +
            '<button class="btn-sm btn-ghost" data-action="copy" data-key="' + safeKey + '">Copy</button>' +
            '<button class="btn-sm btn-ghost" data-action="limits" data-key="' + safeKey + '">Limits</button>' +
            '<button class="btn-sm btn-ok" data-action="extend" data-key="' + safeKey + '">+30d</button>' +
            '<button class="btn-sm btn-warn" data-action="reset-hwid" data-key="' + safeKey + '">Reset HWID</button>' +
            '<button class="btn-sm ' + (isActive ? 'btn-bad' : 'btn-ok') + '" data-action="toggle-revoke" data-key="' + safeKey + '" data-active="' + isActive + '">' + (isActive ? 'Revoke' : 'Restore') + '</button>' +
            '<button class="btn-sm btn-ghost" data-action="delete" data-key="' + safeKey + '">Delete</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');
    }

    function renderTelemetry() {
      if (!telemetryData) return;
      const g = telemetryData.global || {};
      document.getElementById('tmMsgsSent').textContent = (g.messagesSent || 0).toLocaleString();
      document.getElementById('tmContacts').textContent = (g.uniqueContactsCount || 0).toLocaleString();
      document.getElementById('tmCountries').textContent = g.distinctCountriesCount || 0;
      document.getElementById('tmAvgVars').textContent = g.avgVariationsPerCampaign || 0;
      document.getElementById('tmAvgStop').textContent = g.avgStopAtMessage || 0;
      document.getElementById('tmAiHate').textContent = (g.aiFrictionRatePct || 0) + '%';
      document.getElementById('tmGroupEx').textContent = (g.groupExtractionsCount || 0).toLocaleString();
      document.getElementById('tmLimitHits').textContent = ((g.sessionLimitHits || 0) + (g.dailyLimitHits || 0)).toLocaleString();

      const stopBuckets = Object.entries(g.stopPctBuckets || {}).map(([k, v]) => '<span class="pill">' + escHtml(k) + '%: <b>' + v + '</b></span>').join('') || 'None';
      const stopReasons = Object.entries(g.stopReasons || {}).map(([k, v]) => '<span class="pill">' + escHtml(k) + ': <b>' + v + '</b></span>').join('') || 'None';
      document.getElementById('tmStopDetail').innerHTML =
        '<div>Started: <b>' + (g.campaignsStarted || 0) + '</b> • Completed: <b>' + (g.campaignsCompleted || 0) + '</b> • Stopped: <b>' + (g.campaignsStopped || 0) + '</b> • Peak Stop Hour: <b>' + escHtml(g.peakStopHour || '-') + '</b></div>' +
        '<div style="margin-top:6px;">Spintax Campaigns: <b>' + (g.spintaxCampaigns || 0) + '</b> • Image Campaigns: <b>' + (g.imageCampaigns || 0) + '</b> • Scheduled: <b>' + (g.scheduledCampaigns || 0) + '</b></div>' +
        '<div style="margin-top:8px;">Stop Progress Buckets: ' + stopBuckets + '</div>' +
        '<div style="margin-top:6px;">Stop Reasons: ' + stopReasons + '</div>';

      const providers = Object.entries(g.aiProviders || {}).map(([k, v]) => '<span class="pill">' + escHtml(k) + ': <b>' + v + '</b></span>').join('') || 'None';
      document.getElementById('tmAiDetail').innerHTML =
        '<div>AI Replies: <b>' + (g.aiRepliesSent || 0) + '</b> • Zero-Token FAQ Hits: <b>' + (g.aiFaqHits || 0) + '</b> • Tokens: <b>' + (g.aiTokensTotal || 0).toLocaleString() + '</b></div>' +
        '<div style="margin-top:6px;">Negative Sentiments: <b>' + (g.aiNegativeSentiments || 0) + '</b> • Opt-Outs: <b>' + (g.aiOptOuts || 0) + '</b> • Human Handovers: <b>' + (g.aiHandoverRequests || 0) + '</b> • Manual Takeovers: <b>' + (g.aiManualTakeovers || 0) + '</b></div>' +
        '<div style="margin-top:6px;">Group Extractions: <b>' + (g.groupExtractionsCount || 0) + '</b> (' + (g.groupMembersExtractedTotal || 0) + ' members, avg ' + (g.avgMembersPerExtraction || 0) + ') • Joins: <b>' + (g.groupJoinsCount || 0) + '</b> • Number Checks: <b>' + (g.numbersCheckedTotal || 0) + '</b> (' + (g.numbersInvalidTotal || 0) + ' invalid)</div>' +
        '<div style="margin-top:8px;">Providers: ' + providers + '</div>';

      document.getElementById('tmCountryList').innerHTML =
        (g.topCountries || []).map((c) => '<span class="pill mono">' + escHtml(c.iso) + ': <b>' + c.count + '</b></span>').join('') || 'No countries recorded yet.';

      const rows = telemetryData.customers || [];
      document.getElementById('tmBody').innerHTML = rows.map((c) => {
        const upHits = (c.sessionLimitHits || 0) + (c.dailyLimitHits || 0);
        return '<tr>' +
          '<td><div>' + escHtml(c.customerName || '-') + '</div><div class="sub mono">' + escHtml(c.licenseKey) + '</div></td>' +
          '<td><b>' + (c.messagesSent || 0) + '</b> msgs / <b>' + (c.uniqueContactsCount || 0) + '</b> contacts</td>' +
          '<td>' + (c.distinctCountriesCount || 0) + ' (' + escHtml((c.topCountries || []).slice(0, 3).map((x) => x.iso).join(', ') || '-') + ')</td>' +
          '<td>' + (c.avgVariationsPerCampaign || 0) + '</td>' +
          '<td>' + (c.avgStopAtMessage || 0) + ' msgs (' + escHtml(c.peakStopHour || '-') + ')</td>' +
          '<td>' + (c.aiFrictionRatePct || 0) + '% (' + (c.aiFrictionEvents || 0) + '/' + (c.aiRepliesSent || 0) + ')</td>' +
          '<td>' + (c.groupExtractionsCount || 0) + ' (' + (c.groupMembersExtractedTotal || 0) + ' mbrs)</td>' +
          '<td>' + (upHits > 0 ? '<span class="badge b-expired">' + upHits + ' hits</span>' : '0') + '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="8" class="sub">No customer telemetry yet.</td></tr>';
    }

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        ['licenses', 'telemetry', 'releases'].forEach((t) => {
          document.getElementById('tab-' + t).classList.toggle('hidden', btn.dataset.tab !== t);
        });
      });
    });

    document.getElementById('authForm').addEventListener('submit', (e) => {
      e.preventDefault();
      unlockAdmin();
    });

    document.getElementById('cPlan').addEventListener('change', (e) => {
      const p = PLAN_PRESETS[e.target.value];
      if (p) {
        document.getElementById('cMaxSessions').value = p.maxSessions;
        document.getElementById('cMaxMsgs').value = p.maxMessagesPerDay;
      }
      if (e.target.value === 'trial-7d') document.getElementById('cDays').value = 7;
      else if (e.target.value === 'annual') document.getElementById('cDays').value = 365;
      else document.getElementById('cDays').value = 30;
    });

    document.getElementById('createForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/admin/licenses', 'POST', {
          customerName: document.getElementById('cName').value.trim() || 'Customer',
          customerEmail: document.getElementById('cEmail').value.trim(),
          durationDays: Number(document.getElementById('cDays').value || 30),
          maxSeats: Number(document.getElementById('cSeats').value || 1),
          maxSessions: Number(document.getElementById('cMaxSessions').value || 3),
          maxMessagesPerDay: Number(document.getElementById('cMaxMsgs').value || 500),
          plan: document.getElementById('cPlan').value,
          notes: document.getElementById('cNotes').value.trim(),
        });
        await navigator.clipboard?.writeText(res.license.key).catch(() => {});
        showToast('Created & copied: ' + res.license.key);
        document.getElementById('cName').value = '';
        document.getElementById('cEmail').value = '';
        document.getElementById('cNotes').value = '';
        await loadLicenses();
      } catch (err) { alert(err.message); }
    });

    document.getElementById('limitsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!editingLimitsKey) return;
      try {
        await api('/api/admin/licenses/' + encodeURIComponent(editingLimitsKey) + '/limits', 'POST', {
          maxSessions: Number(document.getElementById('limSessions').value || 1),
          maxMessagesPerDay: Number(document.getElementById('limMsgsDay').value || 150),
          maxSeats: Number(document.getElementById('limSeats').value || 1),
          allowAiAutoReply: document.getElementById('limAi').value === 'true',
          allowGroupSuite: document.getElementById('limGroups').value === 'true',
        });
        document.getElementById('limitsModal').classList.add('hidden');
        showToast('Updated limits for ' + editingLimitsKey);
        await loadLicenses();
      } catch (err) { alert(err.message); }
    });

    document.getElementById('cancelLimitsBtn').addEventListener('click', () => {
      document.getElementById('limitsModal').classList.add('hidden');
    });

    document.getElementById('releaseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/releases', 'POST', {
          latestVersion: document.getElementById('rLatest').value.trim(),
          minRequiredVersion: document.getElementById('rMin').value.trim(),
          downloadUrl: document.getElementById('rUrl').value.trim(),
          sha256: document.getElementById('rSha').value.trim(),
          releaseNotes: document.getElementById('rNotes').value.trim(),
        });
        showToast('Release manifest published!');
      } catch (err) { alert(err.message); }
    });

    document.getElementById('searchBox').addEventListener('input', renderTable);
    document.getElementById('refreshAllBtn').addEventListener('click', () => refreshAll().catch((e) => alert(e.message)));
    document.getElementById('logoutBtn').addEventListener('click', logoutAdmin);

    document.getElementById('licBody').addEventListener('click', async (ev) => {
      const btn = ev.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const key = btn.dataset.key;
      if (!key) return;
      try {
        if (action === 'copy') {
          await navigator.clipboard?.writeText(key);
          showToast('Copied ' + key);
        } else if (action === 'limits') {
          openLimitsModal(key);
        } else if (action === 'extend') {
          await api('/api/admin/licenses/' + encodeURIComponent(key) + '/extend', 'POST', { days: 30 });
          showToast('Extended ' + key + ' by +30 days');
          await loadLicenses();
        } else if (action === 'reset-hwid') {
          if (!confirm('Unbind all PCs from ' + key + '?')) return;
          await api('/api/admin/licenses/' + encodeURIComponent(key) + '/reset-hwid', 'POST', {});
          showToast('HWID reset for ' + key);
          await loadLicenses();
        } else if (action === 'toggle-revoke') {
          const ep = btn.dataset.active === 'true' ? 'revoke' : 'reactivate';
          await api('/api/admin/licenses/' + encodeURIComponent(key) + '/' + ep, 'POST', {});
          showToast('Updated status for ' + key);
          await loadLicenses();
        } else if (action === 'delete') {
          if (!confirm('Permanently delete license ' + key + '?')) return;
          await api('/api/admin/licenses/' + encodeURIComponent(key), 'DELETE');
          showToast('Deleted ' + key);
          await loadLicenses();
        }
      } catch (err) { alert(err.message); }
    });

    if (getSecret()) {
      refreshAll().then(() => {
        document.getElementById('authModal').classList.add('hidden');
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

    if (req.method === 'GET' && pathname === '/api/updates/latest') {
      const release = await store.getReleases();
      return sendJson(res, 200, { success: true, ...release });
    }

    // ---- Zero-PII Behavioral Telemetry Ingest ----
    if (req.method === 'POST' && pathname === '/api/telemetry/ingest') {
      if (isRateLimited(clientIp, 120, 60_000)) {
        return sendJson(res, 429, { success: false, code: 'RATE_LIMITED', error: 'Too many requests.' });
      }
      const body = await readJsonBody(req);
      const licenseKey = String(body.licenseKey || '').trim().toUpperCase();
      const hwid = String(body.hwid || '').trim();
      const counters = body.counters && typeof body.counters === 'object' ? body.counters : body;

      if (!licenseKey || !hwid) {
        return sendJson(res, 400, { success: false, error: 'licenseKey and hwid are required.' });
      }
      const record = await store.get(licenseKey);
      if (!record || record.status !== 'active') {
        return sendJson(res, 403, { success: false, error: 'Inactive license.' });
      }
      const bound = (record.hwids || []).some((entry) => entry.hwid === hwid);
      if (!bound) {
        return sendJson(res, 403, { success: false, error: 'Unbound device.' });
      }

      await store.mergeTelemetry(licenseKey, hwid, counters);
      return sendJson(res, 200, { success: true });
    }

    // ---- Public Client License Endpoints ----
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
          termsVersionAccepted: String(body.termsVersionAccepted || '').slice(0, 32),
        });
        if (!check.ok) {
          return sendJson(res, check.status, { success: false, code: check.code, error: check.error }, req);
        }
        const serverNow = Date.now();
        const entitlements = resolveEntitlements(check.record);
        const usage = store.computeUsageSnapshot(check.record, entitlements, serverNow);
        const daysRemaining = computeDaysRemaining(check.record.expiresAt);
        const leaseToken = signLease(check.record, hwid, PRIVATE_KEY_PEM, serverNow);
        const update = await store.getReleases();
        return sendJson(res, 200, {
          success: true,
          leaseToken,
          serverTime: serverNow,
          daysRemaining,
          usage,
          update,
          license: {
            plan: check.record.plan,
            customerName: check.record.customerName,
            expiresAt: check.record.expiresAt,
            daysRemaining,
            maxSeats: check.record.maxSeats,
            entitlements,
            termsVersionAccepted: check.record.termsVersionAccepted || '',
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
        const serverNow = Date.now();
        const entitlements = resolveEntitlements(check.record);
        const usage = store.computeUsageSnapshot(check.record, entitlements, serverNow);
        const daysRemaining = computeDaysRemaining(check.record.expiresAt);
        const leaseToken = signLease(check.record, hwid, PRIVATE_KEY_PEM, serverNow);
        const update = await store.getReleases();
        return sendJson(res, 200, {
          success: true,
          leaseToken,
          serverTime: serverNow,
          daysRemaining,
          usage,
          update,
          license: {
            plan: check.record.plan,
            customerName: check.record.customerName,
            expiresAt: check.record.expiresAt,
            daysRemaining,
            maxSeats: check.record.maxSeats,
            entitlements,
            termsVersionAccepted: check.record.termsVersionAccepted || '',
          },
        }, req);
      }

      if (req.method === 'POST' && pathname === '/api/license/sync') {
        const record = await store.get(licenseKey);
        const check = await validateLicenseRecord(record, hwid, {
          bindIfAvailable: false,
          appVersion: String(body.appVersion || '').slice(0, 32),
        });
        const serverNow = Date.now();
        if (!check.ok) {
          return sendJson(
            res,
            check.status,
            {
              success: false,
              code: check.code,
              error: check.error,
              serverTime: serverNow,
              daysRemaining: 0,
              hardStopReason: check.code,
            },
            req
          );
        }

        const entitlements = resolveEntitlements(check.record);
        const usageDelta = Math.max(0, Math.min(100_000, Math.floor(Number(body.usageDelta) || 0)));
        const batchId = String(body.batchId || '').trim().slice(0, 128);

        let activeRecord = check.record;
        let usage = store.computeUsageSnapshot(activeRecord, entitlements, serverNow);
        if (usageDelta > 0) {
          const recorded = await store.recordUsage(licenseKey, usageDelta, batchId, entitlements, serverNow);
          if (recorded) {
            activeRecord = recorded.record;
            usage = recorded.usage;
          }
        }

        const daysRemaining = computeDaysRemaining(activeRecord.expiresAt);
        const hardStopReason =
          daysRemaining <= 0
            ? 'EXPIRED'
            : usage.remainingToday <= 0
            ? 'DAILY_LIMIT_REACHED'
            : null;
        const leaseToken = signLease(activeRecord, hwid, PRIVATE_KEY_PEM, serverNow);

        return sendJson(
          res,
          200,
          {
            success: true,
            code: 'OK',
            leaseToken,
            serverTime: serverNow,
            expiresAt: activeRecord.expiresAt,
            daysRemaining,
            plan: activeRecord.plan,
            entitlements,
            usage,
            hardStopReason,
          },
          req
        );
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
        const list = (await store.list()).map((l) => ({
          ...l,
          entitlements: resolveEntitlements(l),
        }));
        return sendJson(res, 200, { success: true, licenses: list }, req);
      }

      if (req.method === 'POST' && pathname === '/api/admin/licenses') {
        const body = await readJsonBody(req);
        const plan = String(body.plan || 'pro-monthly').slice(0, 64);
        const planDef = PLAN_DEFAULTS[plan] || PLAN_DEFAULTS['pro-monthly'];
        const durationDays = Math.min(3650, Math.max(1, Math.floor(Number(body.durationDays || 30) || 30)));
        const maxSeats = Math.min(100, Math.max(1, Math.floor(Number(body.maxSeats || 1) || 1)));
        const key = body.customKey ? String(body.customKey).trim().toUpperCase().slice(0, 64) : generateLicenseKey();
        if (!/^[A-Z0-9-]{6,64}$/.test(key)) {
          return sendJson(res, 400, { success: false, error: 'Invalid license key format.' }, req);
        }
        const now = new Date();
        const expiresAt = new Date(now.getTime() + durationDays * 86_400_000).toISOString();

        const entitlements = {
          maxSessions: Math.max(1, Number(body.maxSessions || planDef.maxSessions)),
          maxMessagesPerDay: Math.max(1, Number(body.maxMessagesPerDay || planDef.maxMessagesPerDay)),
          allowAiAutoReply: body.allowAiAutoReply !== undefined ? Boolean(body.allowAiAutoReply) : planDef.allowAiAutoReply,
          allowGroupSuite: body.allowGroupSuite !== undefined ? Boolean(body.allowGroupSuite) : planDef.allowGroupSuite,
        };

        const created = await store.create({
          key,
          customerName: String(body.customerName || 'Customer').slice(0, 120),
          customerEmail: String(body.customerEmail || '').slice(0, 160),
          plan,
          status: 'active',
          maxSeats,
          entitlements,
          hwids: [],
          notes: String(body.notes || '').slice(0, 500),
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          expiresAt,
        });
        return sendJson(res, 201, { success: true, license: created }, req);
      }

      if (req.method === 'GET' && pathname === '/api/admin/telemetry') {
        const [tm, allLicenses] = await Promise.all([store.getTelemetry(), store.list()]);
        const licMap = new Map(allLicenses.map((l) => [l.key, l]));
        const customers = Object.entries(tm.byLicense || {}).map(([licenseKey, bucket]) => {
          const lic = licMap.get(licenseKey);
          return {
            licenseKey,
            customerName: lic?.customerName || 'Unknown',
            plan: lic?.plan || '-',
            ...computeTelemetrySummary(bucket),
          };
        });
        return sendJson(res, 200, {
          success: true,
          global: computeTelemetrySummary(tm.global),
          customers,
        });
      }

      if (req.method === 'GET' && pathname === '/api/admin/releases') {
        return sendJson(res, 200, { success: true, release: await store.getReleases() });
      }

      if (req.method === 'POST' && pathname === '/api/admin/releases') {
        const body = await readJsonBody(req);
        const saved = await store.saveReleases(body);
        return sendJson(res, 200, { success: true, release: saved });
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

      const match = pathname.match(/^\/api\/admin\/licenses\/([^/]+)\/(extend|revoke|reactivate|reset-hwid|limits)$/);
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
        } else if (action === 'limits') {
          const curEnt = resolveEntitlements(existing);
          updated = await store.update(key, {
            maxSeats: body.maxSeats !== undefined ? Math.max(1, Number(body.maxSeats)) : existing.maxSeats,
            entitlements: {
              maxSessions: body.maxSessions !== undefined ? Math.max(1, Number(body.maxSessions)) : curEnt.maxSessions,
              maxMessagesPerDay: body.maxMessagesPerDay !== undefined ? Math.max(1, Number(body.maxMessagesPerDay)) : curEnt.maxMessagesPerDay,
              allowAiAutoReply: body.allowAiAutoReply !== undefined ? Boolean(body.allowAiAutoReply) : curEnt.allowAiAutoReply,
              allowGroupSuite: body.allowGroupSuite !== undefined ? Boolean(body.allowGroupSuite) : curEnt.allowGroupSuite,
            },
          });
        }

        return sendJson(res, 200, {
          success: true,
          license: { ...updated, entitlements: resolveEntitlements(updated) },
        }, req);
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

module.exports = { server, store, handleRequest, computeTelemetrySummary };
