const fs = require('fs');
const path = require('path');
const logger = require('./logger');

const DATA_DIR = path.resolve(__dirname, '../../data');
const TRACKER_FILE = path.join(DATA_DIR, 'processed.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadProcessed() {
  ensureDataDir();
  if (!fs.existsSync(TRACKER_FILE)) {
    return {};
  }
  try {
    const data = fs.readFileSync(TRACKER_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    logger.error('Failed to read tracker file, starting fresh', { error: err.message });
    return {};
  }
}

function saveProcessed(processed) {
  ensureDataDir();
  fs.writeFileSync(TRACKER_FILE, JSON.stringify(processed, null, 2), 'utf-8');
}

function isProcessed(ticketId) {
  const processed = loadProcessed();
  return !!processed[String(ticketId)];
}

function markProcessed(ticketId, details = {}) {
  const processed = loadProcessed();
  processed[String(ticketId)] = {
    processedAt: new Date().toISOString(),
    ...details,
  };
  saveProcessed(processed);
  logger.info(`Ticket ${ticketId} marked as processed`, details);
}

module.exports = { isProcessed, markProcessed, loadProcessed };
