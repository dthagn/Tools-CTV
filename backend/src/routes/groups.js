const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { db, normalizeRow, normalizeRows } = require('../db/database');
const logger = require('../utils/logger');

const router = express.Router();

function normalizeFacebookUrl(rawUrl) {
  let cleaned = String(rawUrl || '').trim();
  if (!cleaned) return null;
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = 'https://' + cleaned;
  }
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host.includes('facebook.com') && !host.includes('fb.com')) {
    return null;
  }

  const groupMatch = parsed.pathname.match(/\/groups\/([^/?#]+)/i);
  if (groupMatch && groupMatch[1]) {
    const identifier = groupMatch[1];
    return {
      url: `https://www.facebook.com/groups/${identifier}`,
      identifier,
      target_type: 'group',
      suggested_name: `Nhóm Facebook (${identifier})`,
    };
  }

  // Allow Facebook page URLs too if pasted
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') return null;
  const slug = cleanPath.replace(/^\//, '').split('/')[0];
  return {
    url: `https://www.facebook.com/${slug}`,
    identifier: slug,
    target_type: 'group',
    suggested_name: `Facebook (${slug})`,
  };
}

// List groups with search & filter
router.get('/', (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const area = String(req.query.area || '').trim();
    const room_type = String(req.query.room_type || '').trim();
    const target_audience = String(req.query.target_audience || '').trim();
    const post_status = String(req.query.post_status || '').trim();
    const favorite_only = req.query.favorite_only === '1' || req.query.favorite_only === 'true';

    let sql = 'SELECT * FROM fb_groups WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND (name LIKE ? OR url LIKE ? OR notes LIKE ? OR area LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (area) {
      sql += ' AND area = ?';
      params.push(area);
    }
    if (room_type) {
      sql += ' AND room_type = ?';
      params.push(room_type);
    }
    if (target_audience) {
      sql += ' AND target_audience = ?';
      params.push(target_audience);
    }
    if (post_status) {
      sql += ' AND post_status = ?';
      params.push(post_status);
    }
    if (favorite_only) {
      sql += ' AND is_favorite = 1';
    }

    sql += ' ORDER BY is_favorite DESC, updated_at DESC';

    const groups = normalizeRows(db.prepare(sql).all(...params));
    const areas = normalizeRows(db.prepare('SELECT DISTINCT area FROM fb_groups WHERE area != "" ORDER BY area ASC').all()).map((r) => r.area);
    const roomTypes = normalizeRows(db.prepare('SELECT DISTINCT room_type FROM fb_groups WHERE room_type != "" ORDER BY room_type ASC').all()).map((r) => r.room_type);
    const audiences = normalizeRows(db.prepare('SELECT DISTINCT target_audience FROM fb_groups WHERE target_audience != "" ORDER BY target_audience ASC').all()).map((r) => r.target_audience);

    res.json({ groups, filters: { areas, roomTypes, audiences } });
  } catch (err) {
    logger.error('Groups', 'Failed to list groups', { error: err.message });
    res.status(500).json({ error: 'Không thể tải danh sách nhóm Facebook' });
  }
});

// Add single group
router.post('/', (req, res) => {
  try {
    const normalized = normalizeFacebookUrl(req.body?.url);
    if (!normalized) {
      return res.status(400).json({ error: 'URL nhóm Facebook không hợp lệ (VD: https://www.facebook.com/groups/tennhom)' });
    }
    const existing = normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE url = ?').get(normalized.url));
    if (existing) {
      return res.status(409).json({ error: 'Nhóm Facebook này đã tồn tại trong danh sách', group: existing });
    }

    const id = uuidv4();
    const now = new Date().toISOString();
    const name = String(req.body?.name || '').trim() || normalized.suggested_name;
    const area = String(req.body?.area || '').trim();
    const room_type = String(req.body?.room_type || '').trim();
    const target_audience = String(req.body?.target_audience || '').trim();
    const notes = String(req.body?.notes || '').trim();
    const is_favorite = req.body?.is_favorite ? 1 : 0;

    db.prepare(`
      INSERT INTO fb_groups (id, name, url, group_identifier, target_type, area, room_type, target_audience, notes, is_favorite, post_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'chua_dang', ?, ?)
    `).run(id, name, normalized.url, normalized.identifier, normalized.target_type, area, room_type, target_audience, notes, is_favorite, now, now);

    const group = normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(id));
    logger.info('Groups', 'Added group', { id, url: normalized.url });
    res.status(201).json({ group });
  } catch (err) {
    logger.error('Groups', 'Failed to add group', { error: err.message });
    res.status(500).json({ error: 'Không thể thêm nhóm Facebook' });
  }
});

// Bulk import multiple URLs (each line can be "URL" or "Tên nhóm | URL")
router.post('/bulk', (req, res) => {
  try {
    const rawText = String(req.body?.urls_text || '');
    const area = String(req.body?.area || '').trim();
    const room_type = String(req.body?.room_type || '').trim();
    const target_audience = String(req.body?.target_audience || '').trim();
    const notes = String(req.body?.notes || '').trim();

    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return res.status(400).json({ error: 'Vui lòng dán ít nhất một URL nhóm Facebook' });
    }

    const added = [];
    const skipped_duplicates = [];
    const invalid_urls = [];
    const seenInBatch = new Set();

    const checkStmt = db.prepare('SELECT id FROM fb_groups WHERE url = ?');
    const insertStmt = db.prepare(`
      INSERT INTO fb_groups (id, name, url, group_identifier, target_type, area, room_type, target_audience, notes, is_favorite, post_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'chua_dang', ?, ?)
    `);

    const now = new Date().toISOString();

    for (const line of lines) {
      let customName = '';
      let rawUrl = line;
      if (line.includes('|')) {
        const parts = line.split('|');
        customName = parts[0].trim();
        rawUrl = parts.slice(1).join('|').trim();
      }
      const normalized = normalizeFacebookUrl(rawUrl);
      if (!normalized) {
        invalid_urls.push(line);
        continue;
      }
      if (seenInBatch.has(normalized.url) || checkStmt.get(normalized.url)) {
        skipped_duplicates.push(normalized.url);
        continue;
      }
      seenInBatch.add(normalized.url);
      const id = uuidv4();
      const name = customName || normalized.suggested_name;
      insertStmt.run(
        id,
        name,
        normalized.url,
        normalized.identifier,
        normalized.target_type,
        area,
        room_type,
        target_audience,
        notes,
        now,
        now
      );
      added.push(normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(id)));
    }

    logger.info('Groups', `Bulk import: added=${added.length}, duplicates=${skipped_duplicates.length}, invalid=${invalid_urls.length}`);
    res.status(201).json({
      added_count: added.length,
      duplicate_count: skipped_duplicates.length,
      invalid_count: invalid_urls.length,
      added,
      skipped_duplicates,
      invalid_urls,
    });
  } catch (err) {
    logger.error('Groups', 'Bulk import failed', { error: err.message });
    res.status(500).json({ error: 'Không thể nhập danh sách URL nhóm' });
  }
});

// Update group
router.put('/:id', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy nhóm' });

    let url = existing.url;
    let group_identifier = existing.group_identifier;
    if (req.body?.url && req.body.url !== existing.url) {
      const normalized = normalizeFacebookUrl(req.body.url);
      if (!normalized) return res.status(400).json({ error: 'URL nhóm Facebook không hợp lệ' });
      const dup = normalizeRow(db.prepare('SELECT id FROM fb_groups WHERE url = ? AND id != ?').get(normalized.url, req.params.id));
      if (dup) return res.status(409).json({ error: 'URL nhóm này đã tồn tại' });
      url = normalized.url;
      group_identifier = normalized.identifier;
    }

    const name = String(req.body?.name ?? existing.name).trim() || existing.name;
    const area = String(req.body?.area ?? existing.area).trim();
    const room_type = String(req.body?.room_type ?? existing.room_type).trim();
    const target_audience = String(req.body?.target_audience ?? existing.target_audience).trim();
    const notes = String(req.body?.notes ?? existing.notes).trim();
    const is_favorite = req.body?.is_favorite !== undefined ? (req.body.is_favorite ? 1 : 0) : existing.is_favorite;
    const post_status = ['chua_dang', 'da_dang', 'cho_duyet', 'loi'].includes(req.body?.post_status)
      ? req.body.post_status
      : existing.post_status;

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE fb_groups
      SET name = ?, url = ?, group_identifier = ?, area = ?, room_type = ?, target_audience = ?, notes = ?, is_favorite = ?, post_status = ?, updated_at = ?
      WHERE id = ?
    `).run(name, url, group_identifier, area, room_type, target_audience, notes, is_favorite, post_status, now, req.params.id);

    const updated = normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(req.params.id));
    res.json({ group: updated });
  } catch (err) {
    logger.error('Groups', 'Failed to update group', { error: err.message });
    res.status(500).json({ error: 'Không thể cập nhật thông tin nhóm' });
  }
});

// Toggle favorite
router.patch('/:id/favorite', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy nhóm' });
    const nextFav = existing.is_favorite ? 0 : 1;
    const now = new Date().toISOString();
    db.prepare('UPDATE fb_groups SET is_favorite = ?, updated_at = ? WHERE id = ?').run(nextFav, now, req.params.id);
    res.json({ group: { ...existing, is_favorite: nextFav, updated_at: now } });
  } catch (err) {
    res.status(500).json({ error: 'Không thể cập nhật yêu thích' });
  }
});

// Update status
router.patch('/:id/status', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy nhóm' });
    const post_status = req.body?.post_status;
    if (!['chua_dang', 'da_dang', 'cho_duyet', 'loi'].includes(post_status)) {
      return res.status(400).json({ error: 'Trạng thái không hợp lệ' });
    }
    const now = new Date().toISOString();
    db.prepare('UPDATE fb_groups SET post_status = ?, updated_at = ? WHERE id = ?').run(post_status, now, req.params.id);
    res.json({ group: { ...existing, post_status, updated_at: now } });
  } catch (err) {
    res.status(500).json({ error: 'Không thể cập nhật trạng thái nhóm' });
  }
});

// Delete single group
router.delete('/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM fb_groups WHERE id = ?').run(req.params.id);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: 'Không thể xóa nhóm' });
  }
});

// Bulk delete
router.post('/bulk-delete', (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (ids.length === 0) return res.status(400).json({ error: 'Chưa chọn nhóm nào để xóa' });
    const stmt = db.prepare('DELETE FROM fb_groups WHERE id = ?');
    for (const id of ids) stmt.run(id);
    res.json({ deleted_count: ids.length });
  } catch (err) {
    res.status(500).json({ error: 'Không thể xóa các nhóm đã chọn' });
  }
});

module.exports = router;
