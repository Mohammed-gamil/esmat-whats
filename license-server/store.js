const fs = require('fs');
const path = require('path');

const BLOB_KEY = 'licenses.json';

class LicenseStore {
  constructor(dataDir) {
    this.dataDir = dataDir || path.join(__dirname, 'data');
    this.filePath = path.join(this.dataDir, 'licenses.json');
    if (!this._useBlob()) {
      fs.mkdirSync(this.dataDir, { recursive: true });
      if (!fs.existsSync(this.filePath)) {
        this._writeLocal({ licenses: {} });
      }
    }
  }

  _useBlob() {
    return Boolean(process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_READ_WRITE_TOKEN.trim());
  }

  _readLocal() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && parsed.licenses ? parsed : { licenses: {} };
    } catch {
      return { licenses: {} };
    }
  }

  _writeLocal(data) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  async _readAll() {
    if (!this._useBlob()) {
      return this._readLocal();
    }
    try {
      const { get } = require('@vercel/blob');
      const result = await get(BLOB_KEY, { access: 'private', useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return { licenses: {} };
      }
      const raw = await new Response(result.stream).text();
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && parsed.licenses ? parsed : { licenses: {} };
    } catch {
      return { licenses: {} };
    }
  }

  async _writeAll(data) {
    if (!this._useBlob()) {
      this._writeLocal(data);
      return;
    }
    const { put } = require('@vercel/blob');
    await put(BLOB_KEY, JSON.stringify(data, null, 2), {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
    });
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
}

module.exports = { LicenseStore };
