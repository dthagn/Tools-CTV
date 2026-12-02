const express = require('express');
const { db, normalizeRow } = require('../db/database');
const { encrypt, decrypt, maskSecret } = require('../utils/crypto');
const facebookService = require('../services/facebookService');
const logger = require('../utils/logger');

const router = express.Router();

function upsertSetting(key, value, isEncrypted = false) {
  const now = new Date().toISOString();
  const stored = isEncrypted && value ? encrypt(value) : String(value ?? '');
  db.prepare(`
    INSERT INTO settings (key, value, is_encrypted, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      is_encrypted = excluded.is_encrypted,
      updated_at = excluded.updated_at
  `).run(key, stored, isEncrypted ? 1 : 0, now);
}

function readRawSetting(key) {
  const row = normalizeRow(db.prepare('SELECT value, is_encrypted FROM settings WHERE key = ?').get(key));
  if (!row) return '';
  if (row.is_encrypted && row.value) {
    try {
      return decrypt(row.value);
    } catch {
      return '';
    }
  }
  return row.value || '';
}

// Get sanitized settings (never returns full secrets/tokens)
router.get('/', (req, res) => {
  try {
    const appId = readRawSetting('meta_app_id');
    const appSecret = readRawSetting('meta_app_secret');
    const accessToken = readRawSetting('meta_access_token');
    const graphApiVersion = readRawSetting('graph_api_version') || 'v21.0';
    const defaultDelaySeconds = Number(readRawSetting('default_delay_seconds') || 30);
    const maxPostsPerHour = Number(readRawSetting('max_posts_per_hour') || 15);
    const connectedPages = facebookService.listConnectedPages();

    res.json({
      settings: {
        meta_app_id: appId,
        has_app_secret: Boolean(appSecret),
        app_secret_masked: maskSecret(appSecret),
        has_access_token: Boolean(accessToken),
        access_token_masked: maskSecret(accessToken),
        graph_api_version: graphApiVersion,
        default_delay_seconds: defaultDelaySeconds,
        max_posts_per_hour: maxPostsPerHour,
      },
      connected_pages: connectedPages,
      meta_capabilities: {
        pages_api_supported: true,
        groups_api_supported: false,
        groups_deprecation_date: '2024-04-22',
        summary:
          'Meta đã chính thức ngừng Facebook Groups API (publish_to_groups) từ 22/04/2024. Ứng dụng hỗ trợ đăng tự động chính thức qua Meta Graph API cho Facebook Pages (cần quyền pages_manage_posts & pages_show_list) và cung cấp luồng Hỗ trợ đăng nhanh tuân thủ chính sách cho Facebook Groups.',
      },
    });
  } catch (err) {
    logger.error('Settings', 'Failed to read settings', { error: err.message });
    res.status(500).json({ error: 'Không thể tải cấu hình' });
  }
});

// Save settings (encrypts secrets/tokens with AES-256-GCM)
router.put('/', (req, res) => {
  try {
    const body = req.body || {};
    if (body.meta_app_id !== undefined) {
      upsertSetting('meta_app_id', String(body.meta_app_id).trim(), false);
    }
    if (body.meta_app_secret !== undefined && String(body.meta_app_secret).trim() !== '') {
      upsertSetting('meta_app_secret', String(body.meta_app_secret).trim(), true);
    }
    if (body.meta_access_token !== undefined && String(body.meta_access_token).trim() !== '') {
      upsertSetting('meta_access_token', String(body.meta_access_token).trim(), true);
    }
    if (body.graph_api_version !== undefined) {
      upsertSetting('graph_api_version', String(body.graph_api_version).trim() || 'v21.0', false);
    }
    if (body.default_delay_seconds !== undefined) {
      const val = Math.max(5, Math.min(3600, Number(body.default_delay_seconds) || 30));
      upsertSetting('default_delay_seconds', String(val), false);
    }
    if (body.max_posts_per_hour !== undefined) {
      const val = Math.max(1, Math.min(60, Number(body.max_posts_per_hour) || 15));
      upsertSetting('max_posts_per_hour', String(val), false);
    }

    logger.info('Settings', 'Updated application & encrypted Meta settings');
    res.json({ saved: true });
  } catch (err) {
    logger.error('Settings', 'Failed to save settings', { error: err.message });
    res.status(500).json({ error: 'Không thể lưu cấu hình' });
  }
});

// Disconnect / clear Meta token & synced pages
router.delete('/meta-token', (req, res) => {
  try {
    db.prepare("DELETE FROM settings WHERE key IN ('meta_access_token', 'meta_app_secret')").run();
    db.prepare('DELETE FROM connected_pages').run();
    logger.info('Settings', 'Cleared stored Meta credentials and connected pages');
    res.json({ cleared: true });
  } catch (err) {
    res.status(500).json({ error: 'Không thể xóa thông tin kết nối Meta' });
  }
});

// Test real Meta Graph API connection & sync Pages
router.post('/test-meta', async (req, res) => {
  try {
    const overrideToken = String(req.body?.access_token || '').trim() || undefined;
    if (overrideToken) {
      upsertSetting('meta_access_token', overrideToken, true);
    }
    const result = await facebookService.testConnection(overrideToken);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (err) {
    logger.error('Settings', 'Test Meta connection exception', { error: err.message });
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Inspect recent system logs
router.get('/logs', (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 80));
  res.json({ logs: logger.getRecentLogs(limit) });
});

module.exports = router;
