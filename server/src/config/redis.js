/**
 * config/redis.js — Redis Client Configuration & Connection Management
 *
 * Uses ioredis to connect to Redis server with automatic reconnection strategies,
 * error handling, and offline fallback queue management.
 */

'use strict';

const Redis  = require('ioredis');
const logger = require('../utils/logger');

const REDIS_HOST     = process.env.REDIS_HOST     || '127.0.0.1';
const REDIS_PORT     = parseInt(process.env.REDIS_PORT) || 6379;
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

let redisClient = null;
let isRedisAvailable = false;

// In-memory fallback storage for environments without a live Redis server
const memoryFallbackStore = new Map();

function createRedisClient() {
  if (redisClient) return redisClient;

  const options = {
    host:                     REDIS_HOST,
    port:                     REDIS_PORT,
    password:                 REDIS_PASSWORD,
    maxRetriesPerRequest:     1,               // Fail fast on requests if offline
    enableOfflineQueue:       false,           // Don't buffer commands when offline
    connectTimeout:           2000,            // 2s timeout
    lazyConnect:              true,            // Connect explicitly on app start
    retryStrategy(times) {
      if (times > 3) {
        logger.warn('Redis reconnection retries exhausted — operating in fallback mode');
        return null; // Stop retrying automatically after 3 attempts
      }
      return Math.min(times * 200, 1000);
    },
  };

  redisClient = new Redis(options);

  redisClient.on('connect', () => {
    isRedisAvailable = true;
    logger.info('Redis connection established', { host: REDIS_HOST, port: REDIS_PORT });
  });

  redisClient.on('ready', () => {
    isRedisAvailable = true;
    logger.info('Redis client ready');
  });

  redisClient.on('error', (err) => {
    isRedisAvailable = false;
    logger.warn('Redis client error (falling back gracefully)', { message: err.message });
  });

  redisClient.on('close', () => {
    isRedisAvailable = false;
    logger.debug('Redis client connection closed');
  });

  return redisClient;
}

/**
 * Initialize connection on app startup
 */
async function initRedis() {
  const client = createRedisClient();
  try {
    await client.connect();
    isRedisAvailable = true;
    return true;
  } catch (err) {
    isRedisAvailable = false;
    logger.warn('Could not connect to Redis server — falling back to DB/in-memory cache', { message: err.message });
    return false;
  }
}

/**
 * Returns whether Redis is currently reachable
 */
function isConnected() {
  return isRedisAvailable && redisClient && redisClient.status === 'ready';
}

module.exports = {
  createRedisClient,
  initRedis,
  isConnected,
  get redisClient() { return createRedisClient(); },
  memoryFallbackStore,
};
