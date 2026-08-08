/**
 * logger.js — Structured Application Logger
 *
 * We use Winston instead of console.log for several reasons:
 *  1. Log levels: debug/info/warn/error — filter by severity
 *  2. Structured JSON format: machine-readable, searchable in log aggregators
 *     like AWS CloudWatch, Datadog, or ELK Stack
 *  3. Timestamps on every entry
 *  4. In development, pretty-print with colors for readability
 *  5. In production, output pure JSON for structured log ingestion
 *
 * Key rule: NEVER log passwords, JWT secrets, or refresh tokens.
 */

'use strict';

const winston = require('winston');

const { combine, timestamp, json, colorize, printf, errors } = winston.format;

// ──────────────────────────────────────────────
// Custom format for development (human-readable)
// ──────────────────────────────────────────────

const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ timestamp, level, message, stack, ...meta }) => {
    let log = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length) {
      log += ` ${JSON.stringify(meta)}`;
    }
    if (stack) {
      log += `\n${stack}`;
    }
    return log;
  })
);

// ──────────────────────────────────────────────
// Production format (structured JSON)
// ──────────────────────────────────────────────

const prodFormat = combine(
  timestamp(),
  errors({ stack: true }),
  json()
);

// ──────────────────────────────────────────────
// Logger instance
// ──────────────────────────────────────────────

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  format: process.env.NODE_ENV === 'production' ? prodFormat : devFormat,
  transports: [
    new winston.transports.Console({
      silent: process.env.NODE_ENV === 'test', // Suppress logs during testing
    }),
    // Future: add file transport for production
    // new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    // new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

// ──────────────────────────────────────────────
// Morgan stream adapter
// ──────────────────────────────────────────────

/**
 * Morgan writes HTTP request logs as plain strings.
 * We adapt it to write through Winston so all logs stay unified.
 */
const morganStream = {
  write: (message) => {
    logger.http(message.trim());
  },
};

module.exports = logger;
module.exports.morganStream = morganStream;
