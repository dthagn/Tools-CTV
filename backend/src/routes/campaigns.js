const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { v4: uuidv4 } = require('uuid');
const { db, STORAGE_DIR, normalizeRow, normalizeRows } = require('../db/database');
const postingQueue = require('../services/postingQueue');
const logger = require('../utils/logger');

const router = express.Router();

function hydrateCampaignItems(campaignId) {
  const items = normalizeRows(
    db.prepare('SELECT * FROM campaign_items WHERE campaign_id = ? ORDER BY sort_order ASC').all(campaignId)
  );
  return items.map((item) => {
    let imageIds = [];
    try {
      imageIds = JSON.parse(item.image_ids_json || '[]');
    } catch {
      imageIds = [];
    }
    let images = [];
    if (imageIds.length > 0) {
      const placeholders = imageIds.map(() => '?').join(',');
      images = normalizeRows(
        db.prepare(`SELECT * FROM images WHERE id IN (${placeholders}) ORDER BY sort_order ASC`).all(...imageIds)
      );
    } else if (item.folder_id) {
      images = normalizeRows(
        db.prepare('SELECT * FROM images WHERE folder_id = ? ORDER BY sort_order ASC, created_at ASC').all(item.folder_id)
      );
    }
    return {
      ...item,
      image_ids: imageIds,
      images: images.map((img) => ({
        ...img,
        url: `/uploads/${img.relative_path.replace(/\\/g, '/')}`,
      })),
    };
  });
}

// List all campaigns
router.get('/', (req, res) => {
  try {
    const campaigns = normalizeRows(
      db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC').all()
    );
    res.json({ campaigns });
  } catch (err) {
    logger.error('Campaigns', 'Failed to list campaigns', { error: err.message });
    res.status(500).json({ error: 'Không thể tải danh sách chiến dịch' });
  }
});

// Get campaign detail with items & matched images
router.get('/:id', (req, res) => {
  try {
    const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id));
    if (!campaign) return res.status(404).json({ error: 'Không tìm thấy chiến dịch' });
    const items = hydrateCampaignItems(req.params.id);
    res.json({ campaign, items });
  } catch (err) {
    logger.error('Campaigns', 'Failed to fetch campaign detail', { error: err.message });
    res.status(500).json({ error: 'Không thể tải chi tiết chiến dịch' });
  }
});

// Create campaign with validation (duplicate group check, content & image verification)
router.post('/', (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const content_ids = Array.isArray(req.body?.content_ids) ? req.body.content_ids.filter(Boolean) : [];
    const group_ids = Array.isArray(req.body?.group_ids) ? req.body.group_ids.filter(Boolean) : [];
    const page_ids = Array.isArray(req.body?.page_ids) ? req.body.page_ids.filter(Boolean) : [];
    const override_folder_id = req.body?.folder_id || null;
    const override_image_ids = Array.isArray(req.body?.image_ids) ? req.body.image_ids : [];
    const mode = ['assisted_manual', 'meta_api', 'auto_detect'].includes(req.body?.mode)
      ? req.body.mode
      : 'auto_detect';
    const delay_seconds = Math.max(0, Math.min(3600, Number(req.body?.delay_seconds ?? 30)));
    const scheduled_at = req.body?.scheduled_at || null;

    if (!name) return res.status(400).json({ error: 'Vui lòng đặt tên chiến dịch' });
    if (content_ids.length === 0) return res.status(400).json({ error: 'Vui lòng chọn ít nhất một mẫu nội dung' });
    if (group_ids.length === 0 && page_ids.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất một nhóm Facebook hoặc Facebook Page' });
    }

    // Load contents
    const contents = content_ids
      .map((cid) => normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(cid)))
      .filter(Boolean);
    if (contents.length === 0) {
      return res.status(400).json({ error: 'Các mẫu nội dung đã chọn không tồn tại' });
    }

    // Deduplicate groups & pages
    const uniqueGroupIds = [...new Set(group_ids)];
    const uniquePageIds = [...new Set(page_ids)];
    const duplicateGroupsRemoved = group_ids.length - uniqueGroupIds.length;

    const groups = uniqueGroupIds
      .map((gid) => normalizeRow(db.prepare('SELECT * FROM fb_groups WHERE id = ?').get(gid)))
      .filter(Boolean);

    const pages = uniquePageIds
      .map((pid) => normalizeRow(db.prepare('SELECT * FROM connected_pages WHERE page_id = ?').get(pid)))
      .filter(Boolean);

    const targets = [
      ...pages.map((p) => ({
        group_id: null,
        page_id: p.page_id,
        target_type: 'page',
        target_name: `[Page] ${p.name}`,
        target_url: `https://www.facebook.com/${p.page_id}`,
        posting_method: mode === 'assisted_manual' ? 'assisted_manual' : 'meta_graph_api',
      })),
      ...groups.map((g) => ({
        group_id: g.id,
        page_id: '',
        target_type: 'group',
        target_name: g.name,
        target_url: g.url,
        posting_method: mode === 'meta_api' ? 'meta_graph_api' : 'assisted_manual',
      })),
    ];

    if (targets.length === 0) {
      return res.status(400).json({ error: 'Không tìm thấy nhóm hoặc Page hợp lệ để tạo chiến dịch' });
    }

    const campaignId = uuidv4();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO campaigns (id, name, status, mode, delay_seconds, scheduled_at, total_items, created_at, updated_at)
      VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?)
    `).run(campaignId, name, mode, delay_seconds, scheduled_at, targets.length, now, now);

    const insertItem = db.prepare(`
      INSERT INTO campaign_items (
        id, campaign_id, group_id, target_name, target_url, target_type, page_id,
        content_id, content_title, content_body, folder_id, image_ids_json,
        posting_method, status, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?)
    `);

    // Round-robin pair contents across targets while strictly keeping each content's matched images!
    targets.forEach((target, idx) => {
      const content = contents[idx % contents.length];
      const itemFolderId = content.folder_id || override_folder_id || null;
      let itemImageIds = [];
      try {
        itemImageIds = JSON.parse(content.image_ids_json || '[]');
      } catch {
        itemImageIds = [];
      }
      if (itemImageIds.length === 0 && !content.folder_id && override_image_ids.length > 0) {
        itemImageIds = override_image_ids;
      }

      insertItem.run(
        uuidv4(),
        campaignId,
        target.group_id,
        target.target_name,
        target.target_url,
        target.target_type,
        target.page_id,
        content.id,
        content.title,
        content.body, // verbatim snapshot
        itemFolderId,
        JSON.stringify(itemImageIds),
        target.posting_method,
        idx,
        now,
        now
      );
    });

    const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId));
    const items = hydrateCampaignItems(campaignId);

    logger.info('Campaigns', `Created campaign "${name}" with ${items.length} targets`, {
      campaignId,
      mode,
      duplicateGroupsRemoved,
    });

    res.status(201).json({
      campaign,
      items,
      validation: {
        duplicate_groups_removed: duplicateGroupsRemoved,
        total_targets: items.length,
      },
    });
  } catch (err) {
    logger.error('Campaigns', 'Failed to create campaign', { error: err.message });
    res.status(500).json({ error: 'Không thể tạo chiến dịch' });
  }
});

// Start or Resume campaign
router.post('/:id/start', (req, res) => {
  try {
    const summary = postingQueue.startCampaign(req.params.id);
    const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id));
    const items = hydrateCampaignItems(req.params.id);
    res.json({ campaign, items, summary });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Pause campaign
router.post('/:id/pause', (req, res) => {
  try {
    const summary = postingQueue.pauseCampaign(req.params.id);
    const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id));
    const items = hydrateCampaignItems(req.params.id);
    res.json({ campaign, items, summary });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Retry failed items (optionally switching deprecated Group API items to assisted_manual)
router.post('/:id/retry-failed', (req, res) => {
  try {
    const switchToAssisted = Boolean(req.body?.switch_to_assisted);
    const result = postingQueue.retryFailedItems(req.params.id, switchToAssisted);
    const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id));
    const items = hydrateCampaignItems(req.params.id);
    res.json({ ...result, campaign, items });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Confirm real outcome for an assisted-manual item
router.post('/:id/items/:itemId/confirm', (req, res) => {
  try {
    const { outcome, post_url, error_message } = req.body || {};
    const summary = postingQueue.confirmManualItem(req.params.id, req.params.itemId, {
      outcome,
      post_url,
      error_message,
    });
    const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id));
    const items = hydrateCampaignItems(req.params.id);
    res.json({ campaign, items, summary });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Open matched image folder in Windows Explorer for a specific campaign item
router.post('/:id/items/:itemId/open-images', (req, res) => {
  try {
    const item = normalizeRow(
      db.prepare('SELECT * FROM campaign_items WHERE id = ? AND campaign_id = ?').get(req.params.itemId, req.params.id)
    );
    if (!item) return res.status(404).json({ error: 'Không tìm thấy tác vụ' });
    if (!item.folder_id) {
      return res.status(400).json({ error: 'Bài đăng này chưa được gắn thư mục ảnh' });
    }
    const folderPath = path.join(STORAGE_DIR, item.folder_id);
    fs.mkdirSync(folderPath, { recursive: true });
    if (process.platform === 'win32') {
      spawn('explorer.exe', [folderPath], { detached: true, stdio: 'ignore' }).unref();
    }
    res.json({ opened: true, path: folderPath });
  } catch (err) {
    res.status(500).json({ error: 'Không thể mở thư mục ảnh' });
  }
});

// Delete campaign
router.delete('/:id', (req, res) => {
  try {
    postingQueue.pauseCampaign(req.params.id);
    db.prepare('DELETE FROM campaigns WHERE id = ?').run(req.params.id);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: 'Không thể xóa chiến dịch' });
  }
});

module.exports = router;
