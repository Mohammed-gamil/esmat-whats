const fs = require('fs');
const path = require('path');

const LICENSES_KEY = 'licenses.json';
const RELEASES_KEY = 'releases.json';
const TELEMETRY_KEY = 'telemetry.json';

const DEFAULT_RELEASES = {
  latestVersion: '1.1.0',
  minRequiredVersion: '1.0.0',
  downloadUrl: '',
  sha256: '',
  releaseNotes: 'Initial commercial release.',
  updatedAt: new Date(0).toISOString(),
};

const NUMERIC_COUNTERS = [
  'campaignsStarted',
  'campaignsCompleted',
  'campaignsPaused',
  'campaignsStopped',
  'variationsSum',
  'spintaxCampaigns',
  'imageCampaigns',
  'scheduledCampaigns',
  'stopAtIndexSum',
  'stopEventsCount',
  'messagesSent',
  'messagesFailed',
  'messagesSkippedDnc',
  'uniqueContactsCount',
  'aiRepliesSent',
  'aiFaqHits',
  'aiTokensTotal',
  'aiNegativeSentiments',
  'aiOptOuts',
  'aiHandoverRequests',
  'aiManualTakeovers',
  'aiErrorFallbacks',
  'groupExtractionsCount',
  'groupMembersExtractedTotal',
  'groupJoinsCount',
  'groupCreationsCount',
  'groupMemberAddsCount',
  'numberChecksCount',
  'numbersCheckedTotal',
  'numbersInvalidTotal',
  'sessionsCreatedCount',
  'sessionDisconnectsCount',
  'sessionLimitHits',
  'dailyLimitHits',
  'csvImportsCount',
  'csvReportExportsCount',
  'leadsExportsCount',
  'inboxManualRepliesCount',
  'dncManualAddsCount',
  'appLaunchesCount',
];

const MAP_FIELDS = [
  'countries',
  'stopPctBuckets',
  'stopHourHistogram',
  'stopReasons',
  'aiProviders',
  'tabVisits',
];

function emptyTelemetryBucket() {
  const b = { updatedAt: new Date().toISOString() };
  for (const k of NUMERIC_COUNTERS) b[k] = 0;
  for (const m of MAP_FIELDS) b[m] = {};
  return b;
}

function safeAddPositiveInt(cur, delta, maxDelta = 1_000_000) {
  const n = Math.floor(Number(delta) || 0);
  if (n <= 0 || n > maxDelta) return cur;
  return cur + n;
}

function mergeSafeMap(target, incoming, keyPattern) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return;
  for (const [rawKey, rawVal] of Object.entries(incoming)) {
    const cleanKey = String(rawKey).trim().slice(0, 32);
    if (!keyPattern.test(cleanKey)) continue;
    const n = Math.floor(Number(rawVal) || 0);
    if (n > 0 && n <= 1_000_000) {
      target[cleanKey] = (target[cleanKey] || 0) + n;
    }
  }
}

function applyDelta(bucket, payload) {
  if (!payload || typeof payload !== 'object') return bucket;
  for (const k of NUMERIC_COUNTERS) {
    bucket[k] = safeAddPositiveInt(bucket[k] || 0, payload[k]);
  }
  mergeSafeMap(bucket.countries, payload.countries, /^[A-Z0-9/_-]{2,12}$/);
  mergeSafeMap(bucket.stopPctBuckets, payload.stopPctBuckets, /^(0-25|26-50|51-75|76-99|100)$/);
  mergeSafeMap(bucket.stopHourHistogram, payload.stopHourHistogram, /^([01]?\d|2[0-3])$/);
  mergeSafeMap(bucket.stopReasons, payload.stopReasons, /^[a-z0-9_]{2,32}$/);
  mergeSafeMap(bucket.aiProviders, payload.aiProviders, /^[a-z0-9_-]{2,24}$/);
  mergeSafeMap(bucket.tabVisits, payload.tabVisits, /^[a-z0-9_-]{2,24}$/);
  bucket.updatedAt = new Date().toISOString();
  return bucket;
}

class LicenseStore {
  constructor(dataDir) {
    this.dataDir = dataDir || path.join(__dirname, 'data');
    this.filePath = path.join(this.dataDir, LICENSES_KEY);
    if (!this._useBlob()) {
      fs.mkdirSync(this.dataDir, { recursive: true });
      if (!fs.existsSync(this.filePath)) {
        this._writeLocalFile(LICENSES_KEY, { licenses: {} });
      }
    }
  }

  _useBlob() {
    return Boolean(process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_READ_WRITE_TOKEN.trim());
  }

  _readLocalFile(filename, fallback) {
    try {
      const fp = path.join(this.dataDir, filename);
      if (!fs.existsSync(fp)) return fallback;
      const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  _writeLocalFile(filename, data) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const fp = path.join(this.dataDir, filename);
    const tmpPath = `${fp}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, fp);
  }

  async _readJson(blobKey, fallback) {
    if (!this._useBlob()) {
      return this._readLocalFile(blobKey, fallback);
    }
    try {
      const { get } = require('@vercel/blob');
      const result = await get(blobKey, { access: 'private', useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return fallback;
      }
      const raw = await new Response(result.stream).text();
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  async _writeJson(blobKey, data) {
    if (!this._useBlob()) {
      this._writeLocalFile(blobKey, data);
      return;
    }
    const { put } = require('@vercel/blob');
    await put(blobKey, JSON.stringify(data, null, 2), {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
    });
  }

  async _readAll() {
    const parsed = await this._readJson(LICENSES_KEY, { licenses: {} });
    return parsed && parsed.licenses ? parsed : { licenses: {} };
  }

  async _writeAll(data) {
    await this._writeJson(LICENSES_KEY, data);
  }

  async list() {
    const db = await this._readAll();
    return Object.values(db.licenses).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async get(key) {
    if (!key) return null;
    const normalized = String(key).trim().toUpperCase();
    const db = await this._readAll();
    return db.licenses[normalized] || null;
  }

  async create(record) {
    const db = await this._readAll();
    const normalized = String(record.key).trim().toUpperCase();
    db.licenses[normalized] = { ...record, key: normalized };
    await this._writeAll(db);
    return db.licenses[normalized];
  }

  async update(key, updater) {
    const db = await this._readAll();
    const normalized = String(key).trim().toUpperCase();
    const existing = db.licenses[normalized];
    if (!existing) return null;
    const next = typeof updater === 'function' ? updater(existing) : { ...existing, ...updater };
    next.updatedAt = new Date().toISOString();
    db.licenses[normalized] = next;
    await this._writeAll(db);
    return next;
  }

  async delete(key) {
    const db = await this._readAll();
    const normalized = String(key).trim().toUpperCase();
    if (!db.licenses[normalized]) return false;
    delete db.licenses[normalized];
    await this._writeAll(db);
    return true;
  }

  /**
   * Computes normalized UTC daily & total usage snapshot for a license record.
   */
  computeUsageSnapshot(record, entitlements, nowMs = Date.now()) {
    const today = new Date(nowMs).toISOString().slice(0, 10);
    const rawUsage = record?.usage && typeof record.usage === 'object' ? record.usage : {};
    const sameDay = rawUsage.quotaDate === today;
    const dailyUsed = sameDay ? Math.max(0, Math.floor(Number(rawUsage.dailyUsed) || 0)) : 0;
    const totalUsed = Math.max(0, Math.floor(Number(rawUsage.totalUsed) || 0));
    const maxMessagesPerDay = Math.max(1, Math.floor(Number(entitlements?.maxMessagesPerDay) || 500));
    return {
      quotaDate: today,
      dailyUsed,
      maxMessagesPerDay,
      remainingToday: Math.max(0, maxMessagesPerDay - dailyUsed),
      totalUsed,
    };
  }

  /**
   * Atomically increments license usage with UTC rollover and idempotent batchId dedup.
   */
  async recordUsage(key, delta, batchId, entitlements, nowMs = Date.now()) {
    const normalized = String(key || '').trim().toUpperCase();
    const cleanDelta = Math.max(0, Math.min(100_000, Math.floor(Number(delta) || 0)));
    const cleanBatchId = String(batchId || '').trim().slice(0, 128);
    const today = new Date(nowMs).toISOString().slice(0, 10);

    let applied = false;
    const updated = await this.update(normalized, (existing) => {
      const curUsage = existing.usage && typeof existing.usage === 'object' ? existing.usage : {};
      const seenBatches = Array.isArray(curUsage.processedBatchIds) ? [...curUsage.processedBatchIds] : [];
      const baseDaily = curUsage.quotaDate === today ? Math.max(0, Math.floor(Number(curUsage.dailyUsed) || 0)) : 0;
      const baseTotal = Math.max(0, Math.floor(Number(curUsage.totalUsed) || 0));

      if (cleanDelta <= 0 || (cleanBatchId && seenBatches.includes(cleanBatchId))) {
        return {
          ...existing,
          usage: {
            quotaDate: today,
            dailyUsed: baseDaily,
            totalUsed: baseTotal,
            processedBatchIds: seenBatches.slice(-50),
          },
        };
      }

      applied = true;
      if (cleanBatchId) seenBatches.push(cleanBatchId);
      return {
        ...existing,
        usage: {
          quotaDate: today,
          dailyUsed: baseDaily + cleanDelta,
          totalUsed: baseTotal + cleanDelta,
          processedBatchIds: seenBatches.slice(-50),
        },
      };
    });

    if (!updated) return null;
    return {
      record: updated,
      applied,
      usage: this.computeUsageSnapshot(updated, entitlements, nowMs),
    };
  }

  // ---- Releases Manifest ----
  async getReleases() {
    const rel = await this._readJson(RELEASES_KEY, DEFAULT_RELEASES);
    return { ...DEFAULT_RELEASES, ...rel };
  }

  async saveReleases(cfg) {
    const current = await this.getReleases();
    const next = {
      ...current,
      latestVersion: String(cfg.latestVersion || current.latestVersion).trim(),
      minRequiredVersion: String(cfg.minRequiredVersion || current.minRequiredVersion).trim(),
      downloadUrl: String(cfg.downloadUrl ?? current.downloadUrl).trim(),
      sha256: String(cfg.sha256 ?? current.sha256).trim().toLowerCase(),
      releaseNotes: String(cfg.releaseNotes ?? current.releaseNotes).trim(),
      updatedAt: new Date().toISOString(),
    };
    await this._writeJson(RELEASES_KEY, next);
    return next;
  }

  // ---- Zero-PII Behavioral Telemetry ----
  async getTelemetry() {
    const raw = await this._readJson(TELEMETRY_KEY, { global: emptyTelemetryBucket(), byLicense: {} });
    return {
      global: { ...emptyTelemetryBucket(), ...(raw.global || {}) },
      byLicense: raw.byLicense && typeof raw.byLicense === 'object' ? raw.byLicense : {},
    };
  }

  async mergeTelemetry(licenseKey, hwid, payload) {
    const normalized = String(licenseKey || 'UNKNOWN').trim().toUpperCase();
    const db = await this.getTelemetry();
    applyDelta(db.global, payload);

    const existingCustomer = db.byLicense[normalized]
      ? { ...emptyTelemetryBucket(), ...db.byLicense[normalized] }
      : emptyTelemetryBucket();
    applyDelta(existingCustomer, payload);
    existingCustomer.lastHwidTail = String(hwid || '').slice(-8);
    db.byLicense[normalized] = existingCustomer;

    await this._writeJson(TELEMETRY_KEY, db);
    return db;
  }
}

module.exports = { LicenseStore, emptyTelemetryBucket, NUMERIC_COUNTERS, MAP_FIELDS };
