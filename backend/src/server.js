const express = require('express');
const cors = require('cors');
const fs = require('node:fs');
const path = require('node:path');
const { STORAGE_DIR } = require('./db/database');
const logger = require('./utils/logger');

const imagesRouter = require('./routes/images');
const contentsRouter = require('./routes/contents');
const groupsRouter = require('./routes/groups');
const campaignsRouter = require('./routes/campaigns');
const historyRouter = require('./routes/history');
const settingsRouter = require('./routes/settings');

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static image uploads
app.use('/uploads', express.static(STORAGE_DIR));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'RoomPost AI Backend',
    timestamp: new Date().toISOString(),
  });
});

// Core API modules
app.use('/api/images', imagesRouter);
app.use('/api/contents', contentsRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/campaigns', campaignsRouter);
app.use('/api/history', historyRouter);
app.use('/api/settings', settingsRouter);

// Serve built frontend if available (production mode)
const frontendDist = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, _next) => {
  logger.error('Server', `Unhandled error on ${req.method} ${req.originalUrl}`, { error: err.message });
  res.status(err.status || 500).json({ error: err.message || 'Lỗi máy chủ nội bộ' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    logger.info('Server', `RoomPost AI Backend listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
