const path = require('node:path');
const { db, STORAGE_DIR, normalizeRow, normalizeRows } = require('../db/database');
const facebookService = require('./facebookService');
const logger = require('../utils/logger');

// Track active campaign runners in memory (single-process queue)
const activeRunners = new Map();

function recalculateCampaign(campaignId) {
  const items = normalizeRows(
    db.prepare('SELECT status FROM campaign_items WHERE campaign_id = ?').all(campaignId)
  );
  const total = items.length;
  const success = items.filter((i) => i.status === 'success').length;
  const failed = items.filter((i) => i.status === 'failed').length;
  const pendingApproval = items.filter((i) => i.status === 'pending_approval').length;
  const skipped = items.filter((i) => i.status === 'skipped').length;
  const remaining = items.filter((i) =>
    ['queued', 'processing', 'awaiting_user_action'].includes(i.status)
  ).length;

  const campaign = normalizeRow(db.prepare('SELECT status FROM campaigns WHERE id = ?').get(campaignId));
  let nextStatus = campaign?.status || 'draft';
  if (remaining === 0 && total > 0) {
    nextStatus = failed > 0 ? 'completed_with_errors' : 'completed';
    activeRunners.delete(campaignId);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE campaigns
    SET total_items = ?, success_count = ?, failed_count = ?, pending_approval_count = ?, skipped_count = ?, status = ?, updated_at = ?
    WHERE id = ?
  `).run(total, success, failed, pendingApproval, skipped, nextStatus, now, campaignId);

  return { total, success, failed, pendingApproval, skipped, remaining, status: nextStatus };
}

function getImagePathsForItem(item) {
  let imageIds = [];
  try {
    imageIds = JSON.parse(item.image_ids_json || '[]');
  } catch {
    imageIds = [];
  }

  let rows = [];
  if (imageIds.length > 0) {
    const placeholders = imageIds.map(() => '?').join(',');
    rows = normalizeRows(
      db.prepare(`SELECT * FROM images WHERE id IN (${placeholders}) ORDER BY sort_order ASC`).all(...imageIds)
    );
  } else if (item.folder_id) {
    rows = normalizeRows(
      db.prepare('SELECT * FROM images WHERE folder_id = ? ORDER BY sort_order ASC, created_at ASC').all(item.folder_id)
    );
  }
  return rows.map((r) => path.join(STORAGE_DIR, r.relative_path));
}

function syncGroupPostStatus(groupId, itemStatus) {
  if (!groupId) return;
  const map = {
    success: 'da_dang',
    pending_approval: 'cho_duyet',
    failed: 'loi',
  };
  const groupStatus = map[itemStatus];
  if (!groupStatus) return;
  const now = new Date().toISOString();
  db.prepare('UPDATE fb_groups SET post_status = ?, last_posted_at = ?, updated_at = ? WHERE id = ?').run(
    groupStatus,
    now,
    now,
    groupId
  );
}

async function processNextItem(campaignId) {
  const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId));
  if (!campaign || campaign.status !== 'running') {
    activeRunners.delete(campaignId);
    return;
  }

  // If an item is already awaiting user confirmation in assisted_manual mode, wait for user
  const awaiting = normalizeRow(
    db.prepare("SELECT * FROM campaign_items WHERE campaign_id = ? AND status = 'awaiting_user_action' ORDER BY sort_order ASC LIMIT 1").get(campaignId)
  );
  if (awaiting) {
    return;
  }

  const nextItem = normalizeRow(
    db.prepare("SELECT * FROM campaign_items WHERE campaign_id = ? AND status = 'queued' ORDER BY sort_order ASC LIMIT 1").get(campaignId)
  );

  if (!nextItem) {
    recalculateCampaign(campaignId);
    logger.info('PostingQueue', `Campaign ${campaignId} finished all items`);
    return;
  }

  const now = new Date().toISOString();

  // Case 1: Assisted-manual mode (standard compliant path for Facebook Groups)
  if (nextItem.posting_method === 'assisted_manual') {
    db.prepare("UPDATE campaign_items SET status = 'awaiting_user_action', updated_at = ? WHERE id = ?").run(
      now,
      nextItem.id
    );
    recalculateCampaign(campaignId);
    logger.info('PostingQueue', `Item ${nextItem.id} ready for assisted-manual posting`, {
      campaignId,
      target: nextItem.target_name,
    });
    return;
  }

  // Case 2: Official Meta Graph API mode
  db.prepare("UPDATE campaign_items SET status = 'processing', updated_at = ? WHERE id = ?").run(now, nextItem.id);

  try {
    if (nextItem.target_type === 'page' && nextItem.page_id) {
      const imagePaths = getImagePathsForItem(nextItem);
      const result = await facebookService.publishToPage({
        pageId: nextItem.page_id,
        message: nextItem.content_body,
        imagePaths,
        scheduledAt: campaign.scheduled_at,
      });

      const doneAt = new Date().toISOString();
      if (result.ok) {
        db.prepare(`
          UPDATE campaign_items
          SET status = 'success', post_url = ?, meta_post_id = ?, error_message = '', executed_at = ?, updated_at = ?
          WHERE id = ?
        `).run(result.postUrl || '', result.postId || '', doneAt, doneAt, nextItem.id);
      } else {
        // Error is isolated to this item; campaign continues to next item!
        db.prepare(`
          UPDATE campaign_items
          SET status = 'failed', error_message = ?, executed_at = ?, updated_at = ?
          WHERE id = ?
        `).run(result.error || 'Lỗi không xác định từ Meta API', doneAt, doneAt, nextItem.id);
      }
    } else {
      // Group targeted via Meta Graph API -> honest error explaining Meta deprecation (NEVER fake success)
      const doneAt = new Date().toISOString();
      const errMsg = facebookService.getGroupApiLimitationError(nextItem.target_name);
      db.prepare(`
        UPDATE campaign_items
        SET status = 'failed', error_message = ?, executed_at = ?, updated_at = ?
        WHERE id = ?
      `).run(errMsg, doneAt, doneAt, nextItem.id);
      syncGroupPostStatus(nextItem.group_id, 'failed');
    }
  } catch (err) {
    const doneAt = new Date().toISOString();
    logger.error('PostingQueue', `Unhandled error on item ${nextItem.id}`, { error: err.message });
    db.prepare(`
      UPDATE campaign_items
      SET status = 'failed', error_message = ?, executed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(`Lỗi hệ thống: ${err.message}`, doneAt, doneAt, nextItem.id);
    syncGroupPostStatus(nextItem.group_id, 'failed');
  }

  recalculateCampaign(campaignId);

  // Schedule next item with safe pacing delay (if still running)
  const refreshed = normalizeRow(db.prepare('SELECT status, delay_seconds FROM campaigns WHERE id = ?').get(campaignId));
  if (refreshed && refreshed.status === 'running') {
    const hasMore = normalizeRow(
      db.prepare("SELECT id FROM campaign_items WHERE campaign_id = ? AND status = 'queued' LIMIT 1").get(campaignId)
    );
    if (hasMore) {
      const delayMs = Math.max(0, Number(refreshed.delay_seconds || 0)) * 1000;
      const timer = setTimeout(() => {
        activeRunners.delete(campaignId);
        processNextItem(campaignId);
      }, Math.min(delayMs, 3000)); // For API errors/assisted transitions, cap internal wait; UI shows user pacing timer
      activeRunners.set(campaignId, timer);
    } else {
      recalculateCampaign(campaignId);
    }
  }
}

function startCampaign(campaignId) {
  const campaign = normalizeRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId));
  if (!campaign) throw new Error('Không tìm thấy chiến dịch');

  const now = new Date().toISOString();
  db.prepare("UPDATE campaigns SET status = 'running', updated_at = ? WHERE id = ?").run(now, campaignId);
  logger.info('PostingQueue', `Started/resumed campaign ${campaignId}`);
  processNextItem(campaignId);
  return recalculateCampaign(campaignId);
}

function pauseCampaign(campaignId) {
  const timer = activeRunners.get(campaignId);
  if (timer) {
    clearTimeout(timer);
    activeRunners.delete(campaignId);
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE campaigns SET status = 'paused', updated_at = ? WHERE id = ?").run(now, campaignId);
  logger.info('PostingQueue', `Paused campaign ${campaignId}`);
  return recalculateCampaign(campaignId);
}

function confirmManualItem(campaignId, itemId, { outcome, post_url = '', error_message = '' }) {
  const allowed = ['success', 'pending_approval', 'failed', 'skipped'];
  if (!allowed.includes(outcome)) {
    throw new Error('Trạng thái xác nhận không hợp lệ');
  }
  const item = normalizeRow(
    db.prepare('SELECT * FROM campaign_items WHERE id = ? AND campaign_id = ?').get(itemId, campaignId)
  );
  if (!item) throw new Error('Không tìm thấy tác vụ đăng bài');

  const now = new Date().toISOString();
  const cleanUrl = String(post_url || '').trim();
  const cleanErr = outcome === 'failed' ? String(error_message || 'Không có quyền đăng hoặc bị từ chối').trim() : '';

  db.prepare(`
    UPDATE campaign_items
    SET status = ?, post_url = ?, error_message = ?, executed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(outcome, cleanUrl, cleanErr, now, now, itemId);

  syncGroupPostStatus(item.group_id, outcome);
  const summary = recalculateCampaign(campaignId);

  logger.info('PostingQueue', `User confirmed item ${itemId} as ${outcome}`, {
    campaignId,
    target: item.target_name,
    postUrl: cleanUrl,
  });

  // Automatically advance to next queued item if campaign is running
  const campaign = normalizeRow(db.prepare('SELECT status FROM campaigns WHERE id = ?').get(campaignId));
  if (campaign && campaign.status === 'running') {
    processNextItem(campaignId);
  }

  return summary;
}

function retryFailedItems(campaignId, switchToAssisted = false) {
  const failedItems = normalizeRows(
    db.prepare("SELECT id, target_type FROM campaign_items WHERE campaign_id = ? AND status = 'failed'").all(campaignId)
  );
  if (failedItems.length === 0) {
    return { retried: 0 };
  }
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    UPDATE campaign_items
    SET status = 'queued',
        posting_method = ?,
        error_message = '',
        retry_count = retry_count + 1,
        updated_at = ?
    WHERE id = ?
  `);
  for (const item of failedItems) {
    const nextMethod = switchToAssisted && item.target_type === 'group' ? 'assisted_manual' : (item.target_type === 'page' ? 'meta_graph_api' : 'assisted_manual');
    stmt.run(nextMethod, now, item.id);
  }
  startCampaign(campaignId);
  logger.info('PostingQueue', `Retrying ${failedItems.length} failed items in campaign ${campaignId}`);
  return { retried: failedItems.length };
}

module.exports = {
  startCampaign,
  pauseCampaign,
  confirmManualItem,
  retryFailedItems,
  recalculateCampaign,
};
