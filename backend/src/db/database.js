const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const logger = require('../utils/logger');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STORAGE_DIR = path.join(__dirname, '..', '..', 'storage', 'images');
const DB_PATH = process.env.ROOMPOST_DB_PATH || path.join(DATA_DIR, 'roompost.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(STORAGE_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS image_folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      room_code TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      filename TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (folder_id) REFERENCES image_folders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Chung',
      body TEXT NOT NULL,
      folder_id TEXT,
      image_ids_json TEXT NOT NULL DEFAULT '[]',
      source_type TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (folder_id) REFERENCES image_folders(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS fb_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      group_identifier TEXT NOT NULL DEFAULT '',
      target_type TEXT NOT NULL DEFAULT 'group',
      area TEXT NOT NULL DEFAULT '',
      room_type TEXT NOT NULL DEFAULT '',
      target_audience TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      post_status TEXT NOT NULL DEFAULT 'chua_dang',
      last_posted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      mode TEXT NOT NULL DEFAULT 'auto_detect',
      delay_seconds INTEGER NOT NULL DEFAULT 30,
      scheduled_at TEXT,
      total_items INTEGER NOT NULL DEFAULT 0,
      success_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      pending_approval_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaign_items (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      group_id TEXT,
      target_name TEXT NOT NULL,
      target_url TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'group',
      page_id TEXT NOT NULL DEFAULT '',
      content_id TEXT,
      content_title TEXT NOT NULL,
      content_body TEXT NOT NULL,
      folder_id TEXT,
      image_ids_json TEXT NOT NULL DEFAULT '[]',
      posting_method TEXT NOT NULL DEFAULT 'assisted_manual',
      status TEXT NOT NULL DEFAULT 'queued',
      post_url TEXT NOT NULL DEFAULT '',
      meta_post_id TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      retry_count INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      executed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
      FOREIGN KEY (group_id) REFERENCES fb_groups(id) ON DELETE SET NULL,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS connected_pages (
      page_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      access_token_enc TEXT NOT NULL,
      tasks_json TEXT NOT NULL DEFAULT '[]',
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      is_encrypted INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_images_folder ON images(folder_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_campaign_items_campaign ON campaign_items(campaign_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_fb_groups_status ON fb_groups(post_status);
  `);

  const now = new Date().toISOString();
  const defaults = [
    ['default_delay_seconds', '30', 0],
    ['max_posts_per_hour', '15', 0],
    ['graph_api_version', 'v21.0', 0],
  ];
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, is_encrypted, updated_at) VALUES (?, ?, ?, ?)'
  );
  for (const [k, v, enc] of defaults) {
    insertSetting.run(k, v, enc, now);
  }

  logger.info('Database', `SQLite initialized at ${DB_PATH}`);
}

initSchema();

function normalizeRow(row) {
  if (!row) return null;
  return { ...row };
}

function normalizeRows(rows) {
  return rows.map((r) => ({ ...r }));
}

module.exports = {
  db,
  DB_PATH,
  STORAGE_DIR,
  normalizeRow,
  normalizeRows,
};
