const express = require('express');
const XLSX = require('xlsx');
const { db, normalizeRow, normalizeRows } = require('../db/database');
const logger = require('../utils/logger');

const router = express.Router();

const STATUS_LABELS = {
  queued: 'Trong hàng đợi',
  processing: 'Đang xử lý',
  awaiting_user_action: 'Chờ thao tác đăng',
  success: 'Thành công',
  pending_approval: 'Chờ duyệt',
  failed: 'Thất bại',
  skipped: 'Đã bỏ qua',
};

// Dashboard summary metrics
router.get('/dashboard', (req, res) => {
  try {
    const totalGroups = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM fb_groups').get()).c;
    const favoriteGroups = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM fb_groups WHERE is_favorite = 1').get()).c;
    const totalFolders = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM image_folders').get()).c;
    const totalImages = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM images').get()).c;
    const totalContents = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM contents').get()).c;
    const totalCampaigns = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM campaigns').get()).c;
    const connectedPages = normalizeRow(db.prepare('SELECT COUNT(*) AS c FROM connected_pages').get()).c;

    const itemStats = normalizeRows(
      db.prepare('SELECT status, COUNT(*) AS c FROM campaign_items GROUP BY status').all()
    );
    const statMap = Object.fromEntries(itemStats.map((r) => [r.status, r.c]));

    const latestCampaign = normalizeRow(
      db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 1').get()
    );

    const recentCampaigns = normalizeRows(
      db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 6').all()
    );

    const recentPosts = normalizeRows(
      db.prepare(`
        SELECT ci.*, c.name AS campaign_name
        FROM campaign_items ci
        JOIN campaigns c ON c.id = ci.campaign_id
        ORDER BY COALESCE(ci.executed_at, ci.updated_at) DESC
        LIMIT 15
      `).all()
    );

    res.json({
      stats: {
        total_groups: totalGroups,
        favorite_groups: favoriteGroups,
        selected_groups_latest_campaign: latestCampaign ? latestCampaign.total_items : 0,
        total_folders: totalFolders,
        total_images: totalImages,
        total_contents: totalContents,
        total_campaigns: totalCampaigns,
        connected_pages: connectedPages,
        success_posts: statMap.success || 0,
        failed_posts: statMap.failed || 0,
        pending_approval_posts: statMap.pending_approval || 0,
        queued_posts: (statMap.queued || 0) + (statMap.awaiting_user_action || 0) + (statMap.processing || 0),
      },
      recent_campaigns: recentCampaigns,
      recent_posts: recentPosts,
    });
  } catch (err) {
    logger.error('History', 'Failed to load dashboard', { error: err.message });
    res.status(500).json({ error: 'Không thể tải dữ liệu Dashboard' });
  }
});

// Query posting history items
function queryHistoryItems({ campaign_id, status, search }) {
  let sql = `
    SELECT ci.*, c.name AS campaign_name
    FROM campaign_items ci
    JOIN campaigns c ON c.id = ci.campaign_id
    WHERE 1=1
  `;
  const params = [];
  if (campaign_id) {
    sql += ' AND ci.campaign_id = ?';
    params.push(campaign_id);
  }
  if (status) {
    sql += ' AND ci.status = ?';
    params.push(status);
  }
  if (search) {
    sql += ' AND (ci.target_name LIKE ? OR ci.content_title LIKE ? OR ci.error_message LIKE ? OR c.name LIKE ?)';
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  sql += ' ORDER BY COALESCE(ci.executed_at, ci.updated_at) DESC';
  return normalizeRows(db.prepare(sql).all(...params));
}

router.get('/items', (req, res) => {
  try {
    const items = queryHistoryItems({
      campaign_id: String(req.query.campaign_id || '').trim(),
      status: String(req.query.status || '').trim(),
      search: String(req.query.search || '').trim(),
    });
    res.json({ items });
  } catch (err) {
    logger.error('History', 'Failed to list history items', { error: err.message });
    res.status(500).json({ error: 'Không thể tải lịch sử đăng bài' });
  }
});

// Export CSV or Excel (.xlsx)
router.get('/export', (req, res) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const items = queryHistoryItems({
      campaign_id: String(req.query.campaign_id || '').trim(),
      status: String(req.query.status || '').trim(),
      search: String(req.query.search || '').trim(),
    });

    const rows = items.map((item, idx) => ({
      STT: idx + 1,
      'Chiến dịch': item.campaign_name,
      'Nhóm / Trang': item.target_name,
      'URL đích': item.target_url,
      'Mẫu nội dung': item.content_title,
      'Phương thức': item.posting_method === 'meta_graph_api' ? 'Meta Graph API' : 'Hỗ trợ đăng thủ công',
      'Trạng thái': STATUS_LABELS[item.status] || item.status,
      'Link bài đăng': item.post_url || '',
      'Nguyên nhân lỗi': item.error_message || '',
      'Thời gian thực hiện': item.executed_at || item.updated_at || '',
    }));

    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'xlsx' || format === 'excel') {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'LichSuDangBai');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="roompost-history-${stamp}.xlsx"`);
      return res.send(buf);
    }

    // CSV with UTF-8 BOM for Vietnamese compatibility in Excel
    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['STT', 'Chiến dịch', 'Nhóm / Trang', 'Trạng thái'];
    const escapeCsv = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const csvLines = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
    ];
    const csvContent = '\uFEFF' + csvLines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="roompost-history-${stamp}.csv"`);
    res.send(csvContent);
  } catch (err) {
    logger.error('History', 'Export failed', { error: err.message });
    res.status(500).json({ error: 'Không thể xuất báo cáo' });
  }
});

module.exports = router;
