const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const { db, STORAGE_DIR, normalizeRow, normalizeRows } = require('../db/database');
const logger = require('../utils/logger');

const router = express.Router();

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const folderId = req.params.id;
    const targetDir = path.join(STORAGE_DIR, folderId);
    fs.mkdirSync(targetDir, { recursive: true });
    cb(null, targetDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 30 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_MIMES.has(file.mimetype) || ALLOWED_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Định dạng ảnh không hỗ trợ: ${file.originalname}. Chỉ chấp nhận JPG, JPEG, PNG, WEBP.`));
    }
  },
});

function withImageUrl(img) {
  return {
    ...img,
    url: `/uploads/${img.relative_path.replace(/\\/g, '/')}`,
  };
}

// List folders with image count and cover image
router.get('/folders', (req, res) => {
  try {
    const folders = normalizeRows(
      db.prepare(`
        SELECT f.*,
          (SELECT COUNT(*) FROM images i WHERE i.folder_id = f.id) AS image_count,
          (SELECT i.relative_path FROM images i WHERE i.folder_id = f.id ORDER BY i.sort_order ASC, i.created_at ASC LIMIT 1) AS cover_path
        FROM image_folders f
        ORDER BY f.updated_at DESC
      `).all()
    ).map((f) => ({
      ...f,
      cover_url: f.cover_path ? `/uploads/${f.cover_path.replace(/\\/g, '/')}` : null,
    }));
    res.json({ folders });
  } catch (err) {
    logger.error('Images', 'Failed to list folders', { error: err.message });
    res.status(500).json({ error: 'Không thể tải danh sách thư mục ảnh' });
  }
});

// Create folder
router.post('/folders', (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const room_code = String(req.body?.room_code || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Vui lòng nhập tên thư mục phòng' });
    }
    const id = uuidv4();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO image_folders (id, name, room_code, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, name, room_code, description, now, now);

    fs.mkdirSync(path.join(STORAGE_DIR, id), { recursive: true });
    logger.info('Images', 'Created image folder', { id, name, room_code });
    res.status(201).json({
      folder: { id, name, room_code, description, image_count: 0, cover_url: null, created_at: now, updated_at: now },
    });
  } catch (err) {
    logger.error('Images', 'Failed to create folder', { error: err.message });
    res.status(500).json({ error: 'Không thể tạo thư mục ảnh' });
  }
});

// Update folder
router.put('/folders/:id', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM image_folders WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy thư mục' });

    const name = String(req.body?.name ?? existing.name).trim();
    if (!name) return res.status(400).json({ error: 'Tên thư mục không được để trống' });
    const room_code = String(req.body?.room_code ?? existing.room_code).trim();
    const description = String(req.body?.description ?? existing.description).trim();
    const now = new Date().toISOString();

    db.prepare(
      'UPDATE image_folders SET name = ?, room_code = ?, description = ?, updated_at = ? WHERE id = ?'
    ).run(name, room_code, description, now, req.params.id);

    res.json({ folder: { ...existing, name, room_code, description, updated_at: now } });
  } catch (err) {
    logger.error('Images', 'Failed to update folder', { error: err.message });
    res.status(500).json({ error: 'Không thể cập nhật thư mục' });
  }
});

// Delete folder & disk files
router.delete('/folders/:id', (req, res) => {
  try {
    const existing = normalizeRow(db.prepare('SELECT * FROM image_folders WHERE id = ?').get(req.params.id));
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy thư mục' });

    db.prepare('DELETE FROM image_folders WHERE id = ?').run(req.params.id);
    const folderPath = path.join(STORAGE_DIR, req.params.id);
    if (fs.existsSync(folderPath)) {
      fs.rmSync(folderPath, { recursive: true, force: true });
    }
    logger.info('Images', 'Deleted folder', { id: req.params.id, name: existing.name });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    logger.error('Images', 'Failed to delete folder', { error: err.message });
    res.status(500).json({ error: 'Không thể xóa thư mục ảnh' });
  }
});

// List images in folder
router.get('/folders/:id/images', (req, res) => {
  try {
    const folder = normalizeRow(db.prepare('SELECT * FROM image_folders WHERE id = ?').get(req.params.id));
    if (!folder) return res.status(404).json({ error: 'Không tìm thấy thư mục' });

    const images = normalizeRows(
      db.prepare('SELECT * FROM images WHERE folder_id = ? ORDER BY sort_order ASC, created_at ASC').all(req.params.id)
    ).map(withImageUrl);

    res.json({ folder, images });
  } catch (err) {
    logger.error('Images', 'Failed to list images', { error: err.message });
    res.status(500).json({ error: 'Không thể tải danh sách ảnh' });
  }
});

// Upload multiple images to folder
router.post('/folders/:id/upload', (req, res, next) => {
  const folder = normalizeRow(db.prepare('SELECT * FROM image_folders WHERE id = ?').get(req.params.id));
  if (!folder) return res.status(404).json({ error: 'Không tìm thấy thư mục đích' });

  upload.array('images', 30)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Lỗi tải ảnh lên' });
    }
    try {
      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ít nhất một tệp ảnh' });
      }
      const maxRow = normalizeRow(
        db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM images WHERE folder_id = ?').get(req.params.id)
      );
      let nextOrder = (maxRow?.max_order ?? -1) + 1;
      const now = new Date().toISOString();
      const inserted = [];

      const insertStmt = db.prepare(`
        INSERT INTO images (id, folder_id, display_name, filename, relative_path, mime_type, size_bytes, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const file of files) {
        const id = uuidv4();
        const relativePath = `${req.params.id}/${file.filename}`;
        // Decode UTF-8 original filename cleanly
        let displayName = file.originalname;
        try {
          displayName = Buffer.from(file.originalname, 'latin1').toString('utf8');
        } catch {
          displayName = file.originalname;
        }
        insertStmt.run(
          id,
          req.params.id,
          displayName,
          file.filename,
          relativePath,
          file.mimetype,
          file.size,
          nextOrder,
          now
        );
        inserted.push(
          withImageUrl({
            id,
            folder_id: req.params.id,
            display_name: displayName,
            filename: file.filename,
            relative_path: relativePath,
            mime_type: file.mimetype,
            size_bytes: file.size,
            sort_order: nextOrder,
            created_at: now,
          })
        );
        nextOrder += 1;
      }

      db.prepare('UPDATE image_folders SET updated_at = ? WHERE id = ?').run(now, req.params.id);
      logger.info('Images', `Uploaded ${inserted.length} images to folder ${req.params.id}`);
      res.status(201).json({ images: inserted });
    } catch (e) {
      logger.error('Images', 'Failed saving uploaded images', { error: e.message });
      res.status(500).json({ error: 'Lỗi lưu thông tin ảnh vào cơ sở dữ liệu' });
    }
  });
});

// Reorder images inside folder
router.put('/folders/:id/reorder', (req, res) => {
  try {
    const imageIds = req.body?.imageIds;
    if (!Array.isArray(imageIds) || imageIds.length === 0) {
      return res.status(400).json({ error: 'Danh sách thứ tự ảnh không hợp lệ' });
    }
    const updateStmt = db.prepare('UPDATE images SET sort_order = ? WHERE id = ? AND folder_id = ?');
    imageIds.forEach((imgId, idx) => {
      updateStmt.run(idx, imgId, req.params.id);
    });
    const now = new Date().toISOString();
    db.prepare('UPDATE image_folders SET updated_at = ? WHERE id = ?').run(now, req.params.id);
    const images = normalizeRows(
      db.prepare('SELECT * FROM images WHERE folder_id = ? ORDER BY sort_order ASC, created_at ASC').all(req.params.id)
    ).map(withImageUrl);
    res.json({ images });
  } catch (err) {
    logger.error('Images', 'Failed to reorder images', { error: err.message });
    res.status(500).json({ error: 'Không thể sắp xếp lại ảnh' });
  }
});

// Open folder in local OS file explorer (Windows Explorer) for fast drag-and-drop to Facebook
router.post('/folders/:id/open-local', (req, res) => {
  try {
    const folder = normalizeRow(db.prepare('SELECT * FROM image_folders WHERE id = ?').get(req.params.id));
    if (!folder) return res.status(404).json({ error: 'Không tìm thấy thư mục' });
    const folderPath = path.join(STORAGE_DIR, req.params.id);
    fs.mkdirSync(folderPath, { recursive: true });

    if (process.platform === 'win32') {
      spawn('explorer.exe', [folderPath], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [folderPath], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [folderPath], { detached: true, stdio: 'ignore' }).unref();
    }
    res.json({ opened: true, path: folderPath });
  } catch (err) {
    logger.error('Images', 'Failed to open local folder', { error: err.message });
    res.status(500).json({ error: 'Không thể mở thư mục trên máy tính' });
  }
});

// Rename image display name
router.patch('/:imageId', (req, res) => {
  try {
    const img = normalizeRow(db.prepare('SELECT * FROM images WHERE id = ?').get(req.params.imageId));
    if (!img) return res.status(404).json({ error: 'Không tìm thấy ảnh' });
    const display_name = String(req.body?.display_name || '').trim();
    if (!display_name) return res.status(400).json({ error: 'Tên ảnh không được để trống' });

    db.prepare('UPDATE images SET display_name = ? WHERE id = ?').run(display_name, req.params.imageId);
    res.json({ image: withImageUrl({ ...img, display_name }) });
  } catch (err) {
    logger.error('Images', 'Failed to rename image', { error: err.message });
    res.status(500).json({ error: 'Không thể đổi tên ảnh' });
  }
});

// Delete single image
router.delete('/:imageId', (req, res) => {
  try {
    const img = normalizeRow(db.prepare('SELECT * FROM images WHERE id = ?').get(req.params.imageId));
    if (!img) return res.status(404).json({ error: 'Không tìm thấy ảnh' });

    db.prepare('DELETE FROM images WHERE id = ?').run(req.params.imageId);
    const fullPath = path.join(STORAGE_DIR, img.relative_path);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
    res.json({ deleted: true, id: req.params.imageId });
  } catch (err) {
    logger.error('Images', 'Failed to delete image', { error: err.message });
    res.status(500).json({ error: 'Không thể xóa ảnh' });
  }
});

module.exports = router;
