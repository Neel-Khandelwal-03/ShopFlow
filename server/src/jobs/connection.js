/**
 * jobs/connection.js — Redis Connection Settings for BullMQ
 *
 * BullMQ requires maxRetriesPerRequest to be set to null on its Redis connections.
 */

'use strict';

const REDIS_HOST     = process.env.REDIS_HOST     || '127.0.0.1';
const REDIS_PORT     = parseInt(process.env.REDIS_PORT) || 6379;
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

const connection = {
  host:                 REDIS_HOST,
  port:                 REDIS_PORT,
  password:             REDIS_PASSWORD,
  maxRetriesPerRequest: null, // Required by BullMQ
  enableOfflineQueue:   false,
};

module.exports = { connection };
