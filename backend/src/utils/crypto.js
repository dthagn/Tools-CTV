const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const KEY_FILE = path.join(DATA_DIR, '.secret.key');
const ALGORITHM = 'aes-256-gcm';

function getOrCreateKey() {
  if (process.env.ROOMPOST_ENCRYPTION_KEY) {
    return crypto.createHash('sha256').update(process.env.ROOMPOST_ENCRYPTION_KEY).digest();
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (hex.length === 64) {
      return Buffer.from(hex, 'hex');
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return key;
}

const SECRET_KEY = getOrCreateKey();

function encrypt(plainText) {
  if (!plainText) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, SECRET_KEY, iv);
  let encrypted = cipher.update(String(plainText), 'utf8', 'base64');
  encrypted += cipher.final('base64');
  const authTag = cipher.getAuthTag().toString('base64');
  return `${iv.toString('base64')}:${authTag}:${encrypted}`;
}

function decrypt(payload) {
  if (!payload) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 3) {
    throw new Error('Dữ liệu mã hóa không hợp lệ');
  }
  const [ivB64, tagB64, encrypted] = parts;
  const decipher = crypto.createDecipheriv(ALGORITHM, SECRET_KEY, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  let decrypted = decipher.update(encrypted, 'base64', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

function maskSecret(plainText) {
  if (!plainText) return '';
  if (plainText.length <= 8) return '••••••••';
  return `${plainText.slice(0, 4)}••••••••${plainText.slice(-4)}`;
}

module.exports = { encrypt, decrypt, maskSecret };
