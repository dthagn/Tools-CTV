const fs = require('node:fs');
const path = require('node:path');
const { db, normalizeRow, normalizeRows } = require('../db/database');
const { encrypt, decrypt } = require('../utils/crypto');
const logger = require('../utils/logger');

const DEFAULT_GRAPH_VERSION = 'v21.0';

function getSetting(key) {
  const row = normalizeRow(db.prepare('SELECT value, is_encrypted FROM settings WHERE key = ?').get(key));
  if (!row) return '';
  if (row.is_encrypted) {
    try {
      return decrypt(row.value);
    } catch (err) {
      logger.error('FacebookService', `Failed to decrypt setting ${key}`, { error: err.message });
      return '';
    }
  }
  return row.value;
}

function getGraphVersion() {
  return getSetting('graph_api_version') || DEFAULT_GRAPH_VERSION;
}

async function testConnection(overrideToken) {
  const token = overrideToken || getSetting('meta_access_token');
  if (!token) {
    return {
      ok: false,
      error: 'Chưa cấu hình Meta Access Token. Vui lòng nhập Access Token trong phần Cài đặt.',
    };
  }

  const version = getGraphVersion();
  const baseUrl = `https://graph.facebook.com/${version}`;

  try {
    const meRes = await fetch(`${baseUrl}/me?fields=id,name&access_token=${encodeURIComponent(token)}`);
    const meData = await meRes.json();

    if (!meRes.ok || meData.error) {
      const msg = meData?.error?.message || `HTTP ${meRes.status}`;
      const code = meData?.error?.code || meRes.status;
      logger.warn('FacebookService', 'Meta /me check failed', { code, msg });
      return {
        ok: false,
        error: `Meta API từ chối kết nối (Mã ${code}): ${msg}`,
        meta_error: meData.error || null,
      };
    }

    // Fetch managed Pages (official supported endpoint)
    let pages = [];
    let pagesWarning = '';
    try {
      const pagesRes = await fetch(
        `${baseUrl}/me/accounts?fields=id,name,category,access_token,tasks&access_token=${encodeURIComponent(token)}`
      );
      const pagesData = await pagesRes.json();
      if (pagesRes.ok && Array.isArray(pagesData.data)) {
        const now = new Date().toISOString();
        const upsertPage = db.prepare(`
          INSERT INTO connected_pages (page_id, name, category, access_token_enc, tasks_json, synced_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(page_id) DO UPDATE SET
            name = excluded.name,
            category = excluded.category,
            access_token_enc = excluded.access_token_enc,
            tasks_json = excluded.tasks_json,
            synced_at = excluded.synced_at
        `);

        pages = pagesData.data.map((p) => {
          const tasks = Array.isArray(p.tasks) ? p.tasks : [];
          if (p.access_token) {
            upsertPage.run(p.id, p.name || p.id, p.category || '', encrypt(p.access_token), JSON.stringify(tasks), now);
          }
          return {
            page_id: p.id,
            name: p.name || p.id,
            category: p.category || '',
            tasks,
            can_publish: tasks.includes('CREATE_CONTENT') || tasks.includes('MANAGE'),
          };
        });
      } else if (pagesData.error) {
        pagesWarning = `Không lấy được danh sách Trang (cần quyền pages_show_list & pages_manage_posts): ${pagesData.error.message}`;
      }
    } catch (e) {
      pagesWarning = `Không thể tải danh sách Facebook Pages: ${e.message}`;
    }

    logger.info('FacebookService', 'Meta Graph API connection verified', {
      userId: meData.id,
      pagesCount: pages.length,
    });

    return {
      ok: true,
      profile: { id: meData.id, name: meData.name },
      pages,
      pages_warning: pagesWarning,
      groups_api_status: {
        supported: false,
        reason:
          'Meta đã chính thức ngừng hỗ trợ Facebook Groups API (publish_to_groups) từ ngày 22/04/2024 trên toàn bộ các phiên bản Graph API. Đăng vào Facebook Group phải thực hiện qua chế độ Hỗ trợ đăng thủ công (Assisted-Manual).',
      },
    };
  } catch (err) {
    logger.error('FacebookService', 'Network error contacting Meta Graph API', { error: err.message });
    return {
      ok: false,
      error: `Không thể kết nối tới graph.facebook.com: ${err.message}`,
    };
  }
}

function listConnectedPages() {
  return normalizeRows(db.prepare('SELECT page_id, name, category, tasks_json, synced_at FROM connected_pages ORDER BY name ASC').all()).map(
    (p) => {
      let tasks = [];
      try {
        tasks = JSON.parse(p.tasks_json || '[]');
      } catch {
        tasks = [];
      }
      return {
        page_id: p.page_id,
        name: p.name,
        category: p.category,
        tasks,
        can_publish: tasks.includes('CREATE_CONTENT') || tasks.includes('MANAGE') || tasks.length === 0,
        synced_at: p.synced_at,
      };
    }
  );
}

async function uploadUnpublishedPhoto(pageId, pageToken, filePath) {
  const version = getGraphVersion();
  const url = `https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}/photos`;
  const fileBuffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  const form = new FormData();
  form.append('published', 'false');
  form.append('access_token', pageToken);
  form.append('source', new Blob([fileBuffer], { type: mime }), path.basename(filePath));

  const res = await fetch(url, { method: 'POST', body: form });
  const data = await res.json();
  if (!res.ok || data.error || !data.id) {
    throw new Error(data?.error?.message || `Lỗi tải ảnh lên Meta API (HTTP ${res.status})`);
  }
  return data.id;
}

async function publishToPage({ pageId, message, imagePaths = [], scheduledAt = null }) {
  const pageRow = normalizeRow(db.prepare('SELECT * FROM connected_pages WHERE page_id = ?').get(pageId));
  if (!pageRow) {
    return {
      ok: false,
      error: `Không tìm thấy Facebook Page (${pageId}) trong danh sách đã kết nối. Vui lòng đồng bộ lại trong Cài đặt.`,
    };
  }

  let pageToken = '';
  try {
    pageToken = decrypt(pageRow.access_token_enc);
  } catch {
    return { ok: false, error: 'Không thể giải mã Page Access Token. Vui lòng kết nối lại Meta API.' };
  }

  const version = getGraphVersion();
  try {
    const mediaIds = [];
    for (const imgPath of imagePaths) {
      if (fs.existsSync(imgPath)) {
        const mediaId = await uploadUnpublishedPhoto(pageId, pageToken, imgPath);
        mediaIds.push(mediaId);
      }
    }

    const params = new URLSearchParams();
    params.set('message', message);
    params.set('access_token', pageToken);

    mediaIds.forEach((mediaId, idx) => {
      params.set(`attached_media[${idx}]`, JSON.stringify({ media_fbid: mediaId }));
    });

    if (scheduledAt) {
      const unixTs = Math.floor(new Date(scheduledAt).getTime() / 1000);
      const nowTs = Math.floor(Date.now() / 1000);
      if (unixTs > nowTs + 600) {
        params.set('published', 'false');
        params.set('scheduled_publish_time', String(unixTs));
      }
    }

    const feedRes = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const feedData = await feedRes.json();

    if (!feedRes.ok || feedData.error || !feedData.id) {
      const msg = feedData?.error?.message || `Meta API trả về lỗi (HTTP ${feedRes.status})`;
      logger.warn('FacebookService', 'Page publish failed', { pageId, msg });
      return { ok: false, error: `Meta Graph API từ chối đăng bài: ${msg}` };
    }

    let postUrl = `https://www.facebook.com/${feedData.id}`;
    try {
      const linkRes = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(feedData.id)}?fields=permalink_url&access_token=${encodeURIComponent(pageToken)}`
      );
      const linkData = await linkRes.json();
      if (linkRes.ok && linkData.permalink_url) {
        postUrl = linkData.permalink_url;
      }
    } catch {
      // fallback URL already constructed
    }

    logger.info('FacebookService', 'Published post to Facebook Page', { pageId, postId: feedData.id });
    return { ok: true, postId: feedData.id, postUrl };
  } catch (err) {
    logger.error('FacebookService', 'Exception during Page publish', { pageId, error: err.message });
    return { ok: false, error: `Lỗi khi gọi Meta Graph API: ${err.message}` };
  }
}

function getGroupApiLimitationError(targetName) {
  return `Nhóm "${targetName}" không hỗ trợ đăng tự động qua API: Meta đã chính thức ngừng Facebook Groups API (publish_to_groups) từ ngày 22/04/2024. Hãy chuyển mục này sang chế độ Hỗ trợ đăng thủ công (mở nhóm + copy nội dung + mở thư mục ảnh).`;
}

module.exports = {
  testConnection,
  listConnectedPages,
  publishToPage,
  getGroupApiLimitationError,
  getSetting,
};
