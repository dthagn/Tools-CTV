const fs = require('node:fs');
const path = require('node:path');

const LOG_DIR = path.join(__dirname, '..', '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'app.log');

fs.mkdirSync(LOG_DIR, { recursive: true });

function formatEntry(level, moduleName, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    module: moduleName,
    message,
    ...(meta !== undefined ? { meta } : {}),
  };
  return JSON.stringify(entry);
}

function writeLog(level, moduleName, message, meta) {
  const line = formatEntry(level, moduleName, message, meta);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch (err) {
    console.error('[Logger] Failed to write log file:', err.message);
  }
  const prefix = `[${new Date().toLocaleTimeString('vi-VN')}] [${level}] [${moduleName}]`;
  if (level === 'ERROR') {
    console.error(prefix, message, meta || '');
  } else if (level === 'WARN') {
    console.warn(prefix, message, meta || '');
  } else {
    console.log(prefix, message, meta || '');
  }
}

function getRecentLogs(limit = 100) {
  try {
    if (!fs.existsSync(LOG_FILE)) return [];
    const content = fs.readFileSync(LOG_FILE, 'utf8');
    const lines = content.trim().split('\n').filter(Boolean);
    return lines
      .slice(-limit)
      .reverse()
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return { timestamp: '', level: 'INFO', module: 'raw', message: line };
        }
      });
  } catch {
    return [];
  }
}

module.exports = {
  info: (moduleName, message, meta) => writeLog('INFO', moduleName, message, meta),
  warn: (moduleName, message, meta) => writeLog('WARN', moduleName, message, meta),
  error: (moduleName, message, meta) => writeLog('ERROR', moduleName, message, meta),
  getRecentLogs,
  LOG_FILE,
};
