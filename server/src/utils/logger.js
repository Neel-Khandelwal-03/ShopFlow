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

const SENSITIVE_KEYS = new Set([
  'password', 'password_hash', 'passwordHash', 'token',
  'accessToken', 'refreshToken', 'authorization', 'secret',
  'creditCard', 'cvv', 'ssn',
]);

function redactSensitiveData(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redactSensitiveData);

  const redacted = {};

  // Copy symbol properties used by Winston logform (e.g. Symbol.for('level'), Symbol.for('message'))
  const symbols = Object.getOwnPropertySymbols(obj);
  for (const sym of symbols) {
    redacted[sym] = obj[sym];
  }

  for (const [key, val] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase()) || SENSITIVE_KEYS.has(key)) {
      redacted[key] = '[REDACTED]';
    } else if (typeof val === 'object' && val !== null && !(val instanceof Error)) {
      redacted[key] = redactSensitiveData(val);
    } else {
      redacted[key] = val;
    }
  }
  return redacted;
}

const redactFormat = winston.format((info) => {
  return redactSensitiveData(info);
})();

// ──────────────────────────────────────────────
// Custom format for development (human-readable)
// ──────────────────────────────────────────────

const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),
  redactFormat,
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
  redactFormat,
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
module.exports.redactSensitiveData = redactSensitiveData;
