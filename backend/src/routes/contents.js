const express = require('express');
const path = require('node:path');
const multer = require('multer');
const mammoth = require('mammoth');
const { parse: parseCsv } = require('csv-parse/sync');
const { v4: uuidv4 } = require('uuid');
const { db, normalizeRow, normalizeRows } = require('../db/database');
const logger = require('../utils/logger');

const router = express.Router();

const uploadMem = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function hydrateContent(row) {
  let imageIds = [];
  try {
    imageIds = JSON.parse(row.image_ids_json || '[]');
  } catch {
    imageIds = [];
  }

  let folder = null;
  let images = [];
  if (row.folder_id) {
    folder = normalizeRow(db.prepare('SELECT id, name, room_code FROM image_folders WHERE id = ?').get(row.folder_id));
    const allFolderImages = normalizeRows(
      db.prepare('SELECT * FROM images WHERE folder_id = ? ORDER BY sort_order ASC, created_at ASC').all(row.folder_id)
    ).map((img) => ({ ...img, url: `/uploads/${img.relative_path.replace(/\\/g, '/')}` }));

    if (imageIds.length > 0) {
      const idSet = new Set(imageIds);
      images = allFolderImages.filter((img) => idSet.has(img.id));
    } else {
      images = allFolderImages;
    }
  }

  return {
    ...row,
    image_ids: imageIds,
    folder,
    images,
  };
}

// List contents
router.get('/', (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();

    let sql = 'SELECT * FROM contents WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND (title LIKE ? OR body LIKE ? OR category LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }
    sql += ' ORDER BY updated_at DESC';

    const rows = normalizeRows(db.prepare(sql).all(...params));
    const contents = rows.map(hydrateContent);
    const categories = normalizeRows(
      db.prepare('SELECT DISTINCT category FROM contents WHERE category != "" ORDER BY category ASC').all()
    ).map((r) => r.category);

    res.json({ contents, categories });
  } catch (err) {
    logger.error('Contents', 'Failed to list contents', { error: err.message });
    res.status(500).json({ error: 'Không thể tải danh sách nội dung' });
  }
});

// Get single content
router.get('/:id', (req, res) => {
  try {
    const row = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(req.params.id));
    if (!row) return res.status(404).json({ error: 'Không tìm thấy mẫu nội dung' });
    res.json({ content: hydrateContent(row) });
  } catch (err) {
    res.status(500).json({ error: 'Lỗi tải nội dung' });
  }
});

// Create content (preserves body verbatim — never alters price, address, phone)
router.post('/', (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || 'Chung').trim() || 'Chung';
    const body = String(req.body?.body ?? '');
    const folder_id = req.body?.folder_id || null;
    const image_ids = Array.isArray(req.body?.image_ids) ? req.body.image_ids : [];

    if (!title) return res.status(400).json({ error: 'Vui lòng nhập tên mẫu nội dung' });
    if (!body.trim()) return res.status(400).json({ error: 'Nội dung bài đăng không được để trống' });

    const id = uuidv4();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO contents (id, title, category, body, folder_id, image_ids_json, source_type, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'manual', ?, ?)
    `).run(id, title, category, body, folder_id, JSON.stringify(image_ids), now, now);

    const created = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(id));
    logger.info('Contents', 'Created content template', { id, title });
    res.status(201).json({ content: hydrateContent(created) });
  } catch (err) {
    logger.error('Contents', 'Failed to create content', { error: err.message });
    res.status(500).json({ error: 'Không thể tạo mẫu nội dung' });
  }
});

// Update content (verbatim)
router.put('/:id', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mẫu nội dung' });

    const title = String(req.body?.title ?? existing.title).trim();
    const category = String(req.body?.category ?? existing.category).trim() || 'Chung';
    const body = req.body?.body !== undefined ? String(req.body.body) : existing.body;
    const folder_id = req.body?.folder_id !== undefined ? (req.body.folder_id || null) : existing.folder_id;
    const image_ids_json =
      req.body?.image_ids !== undefined ? JSON.stringify(req.body.image_ids || []) : existing.image_ids_json;

    if (!title) return res.status(400).json({ error: 'Tên mẫu nội dung không được để trống' });
    if (!body.trim()) return res.status(400).json({ error: 'Nội dung không được để trống' });

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE contents
      SET title = ?, category = ?, body = ?, folder_id = ?, image_ids_json = ?, updated_at = ?
      WHERE id = ?
    `).run(title, category, body, folder_id, image_ids_json, now, req.params.id);

    const updated = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(req.params.id));
    res.json({ content: hydrateContent(updated) });
  } catch (err) {
    logger.error('Contents', 'Failed to update content', { error: err.message });
    res.status(500).json({ error: 'Không thể cập nhật nội dung' });
  }
});

// Duplicate content
router.post('/:id/duplicate', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mẫu nội dung' });

    const id = uuidv4();
    const now = new Date().toISOString();
    const newTitle = `${existing.title} (Bản sao)`;
    db.prepare(`
      INSERT INTO contents (id, title, category, body, folder_id, image_ids_json, source_type, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, newTitle, existing.category, existing.body, existing.folder_id, existing.image_ids_json, existing.source_type, now, now);

    const created = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(id));
    res.status(201).json({ content: hydrateContent(created) });
  } catch (err) {
    logger.error('Contents', 'Failed to duplicate content', { error: err.message });
    res.status(500).json({ error: 'Không thể nhân bản mẫu nội dung' });
  }
});

// Delete content
router.delete('/:id', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mẫu nội dung' });

    db.prepare('DELETE FROM contents WHERE id = ?').run(req.params.id);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    logger.error('Contents', 'Failed to delete content', { error: err.message });
    res.status(500).json({ error: 'Không thể xóa mẫu nội dung' });
  }
});

// Import TXT, DOCX, CSV containing 1 or many content templates
router.post('/import', uploadMem.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Vui lòng chọn tệp TXT, DOCX hoặc CSV' });
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const defaultCategory = String(req.body?.category || 'Import').trim() || 'Import';
    const folderId = req.body?.folder_id || null;
    const baseName = path.basename(req.file.originalname || 'content', ext);

    let items = [];
    let sourceType = 'txt';

    if (ext === '.txt') {
      sourceType = 'txt';
      const raw = req.file.buffer.toString('utf8').replace(/^\uFEFF/, '');
      const blocks = raw
        .split(/\r?\n\s*(?:---|===)\s*\r?\n/)
        .map((b) => b.trim())
        .filter(Boolean);
      items = blocks.map((block, idx) => {
        const firstLine = block.split(/\r?\n/)[0].trim().slice(0, 60);
        return {
          title: blocks.length > 1 ? `${baseName} #${idx + 1} - ${firstLine}` : firstLine || baseName,
          category: defaultCategory,
          body: block,
        };
      });
    } else if (ext === '.docx') {
      sourceType = 'docx';
      const result = await mammoth.extractRawText({ buffer: req.file.buffer });
      const raw = (result.value || '').trim();
      const blocks = raw
        .split(/\r?\n\s*(?:---|===)\s*\r?\n/)
        .map((b) => b.trim())
        .filter(Boolean);
      items = blocks.map((block, idx) => {
        const firstLine = block.split(/\r?\n/)[0].trim().slice(0, 60);
        return {
          title: blocks.length > 1 ? `${baseName} #${idx + 1} - ${firstLine}` : firstLine || baseName,
          category: defaultCategory,
          body: block,
        };
      });
    } else if (ext === '.csv') {
      sourceType = 'csv';
      const raw = req.file.buffer.toString('utf8').replace(/^\uFEFF/, '');
      const records = parseCsv(raw, {
        columns: true,
        skip_empty_lines: true,
        relax_column_count: true,
        trim: false,
      });
      items = records
        .map((rec, idx) => {
          const keys = Object.keys(rec);
          const findVal = (candidates) => {
            for (const c of candidates) {
              const foundKey = keys.find((k) => k.trim().toLowerCase() === c);
              if (foundKey && rec[foundKey] !== undefined && String(rec[foundKey]).trim() !== '') {
                return String(rec[foundKey]);
              }
            }
            return '';
          };
          const body = findVal(['body', 'content', 'noi_dung', 'nội dung', 'noidung', 'text', 'mo_ta']);
          const title = findVal(['title', 'name', 'tieu_de', 'tiêu đề', 'ten', 'tên']) || `${baseName} #${idx + 1}`;
          const category = findVal(['category', 'danh_muc', 'danh mục', 'loai', 'loại']) || defaultCategory;
          return { title: title.trim(), category: category.trim() || defaultCategory, body };
        })
        .filter((i) => i.body && i.body.trim().length > 0);
    } else {
      return res.status(400).json({ error: 'Chỉ hỗ trợ tệp định dạng .txt, .docx hoặc .csv' });
    }

    if (items.length === 0) {
      return res.status(400).json({ error: 'Không tìm thấy nội dung hợp lệ trong tệp tải lên' });
    }

    const now = new Date().toISOString();
    const insertStmt = db.prepare(`
      INSERT INTO contents (id, title, category, body, folder_id, image_ids_json, source_type, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?)
    `);

    const created = [];
    for (const item of items) {
      const id = uuidv4();
      insertStmt.run(id, item.title, item.category, item.body, folderId, sourceType, now, now);
      created.push(hydrateContent(normalizeRow(db.prepare('SELECT * FROM contents WHERE id = ?').get(id))));
    }

    logger.info('Contents', `Imported ${created.length} contents from ${ext}`);
    res.status(201).json({ imported_count: created.length, contents: created });
  } catch (err) {
    logger.error('Contents', 'Import failed', { error: err.message });
    res.status(500).json({ error: `Lỗi đọc tệp nội dung: ${err.message}` });
  }
});

module.exports = router;
