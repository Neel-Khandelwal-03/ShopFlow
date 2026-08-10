/**
 * services/cache.service.js — Cache-Aside & Revocation Layer
 *
 * Provides a clean interface over Redis with an in-memory fallback.
 *
 * Cache Key Conventions:
 *   - Products List:       shopflow:product:list:<hash_or_query_string>
 *   - Product Details:     shopflow:product:detail:<product_id>
 *   - Product Categories:  shopflow:product:categories
 *   - Revoked Tokens:      shopflow:token:revoked:<token_signature_or_jti>
 *
 * Default TTLs (in seconds):
 *   - Product List:       300s  (5 mins)
 *   - Product Details:    600s  (10 mins)
 *   - Product Categories: 3600s (1 hour)
 *   - Revoked Access Token: 900s (15 mins)
 *   - Revoked Refresh Token: 604800s (7 days)
 */

'use strict';

const { redisClient, isConnected, memoryFallbackStore } = require('../config/redis');
const logger = require('../utils/logger');

const TTL = {
  PRODUCT_LIST:       300,    // 5 minutes
  PRODUCT_DETAIL:     600,    // 10 minutes
  PRODUCT_CATEGORIES: 3600,   // 1 hour
  ACCESS_TOKEN:       900,    // 15 minutes
  REFRESH_TOKEN:      604800, // 7 days
};

// ──────────────────────────────────────────────
// Core Cache Methods
// ──────────────────────────────────────────────

/**
 * Get value from cache (Redis or Memory fallback)
 */
async function get(key) {
  if (isConnected()) {
    try {
      const data = await redisClient.get(key);
      if (data !== null) {
        logger.debug(`Cache HIT [Redis]: ${key}`);
        return JSON.parse(data);
      }
      logger.debug(`Cache MISS [Redis]: ${key}`);
      return null;
    } catch (err) {
      logger.warn(`Redis GET error for key ${key}: ${err.message}`);
    }
  }

  // Fallback to memory store
  const fallback = memoryFallbackStore.get(key);
  if (fallback && fallback.expiresAt > Date.now()) {
    logger.debug(`Cache HIT [Memory]: ${key}`);
    return fallback.value;
  } else if (fallback) {
    memoryFallbackStore.delete(key);
  }

  logger.debug(`Cache MISS [Fallback]: ${key}`);
  return null;
}

/**
 * Set value in cache with TTL in seconds
 */
async function set(key, value, ttlSeconds = TTL.PRODUCT_DETAIL) {
  const jsonStr = JSON.stringify(value);

  if (isConnected()) {
    try {
      await redisClient.set(key, jsonStr, 'EX', ttlSeconds);
      logger.debug(`Cache SET [Redis]: ${key} (TTL: ${ttlSeconds}s)`);
    } catch (err) {
      logger.warn(`Redis SET error for key ${key}: ${err.message}`);
    }
  }

  // Store in memory fallback as well
  memoryFallbackStore.set(key, {
    value,
    expiresAt: Date.now() + (ttlSeconds * 1000),
  });
}

/**
 * Delete exact key from cache
 */
async function del(key) {
  memoryFallbackStore.delete(key);

  if (isConnected()) {
    try {
      await redisClient.del(key);
      logger.debug(`Cache DEL [Redis]: ${key}`);
    } catch (err) {
      logger.warn(`Redis DEL error for key ${key}: ${err.message}`);
    }
  }
}

/**
 * Invalidate multiple keys matching pattern (e.g. "shopflow:product:*")
 */
async function delPattern(pattern) {
  // Clear memory fallback matches
  for (const key of memoryFallbackStore.keys()) {
    if (key.includes(pattern.replace('*', '')) || matchGlob(key, pattern)) {
      memoryFallbackStore.delete(key);
    }
  }

  if (isConnected()) {
    try {
      const stream = redisClient.scanStream({
        match: pattern,
        count: 100,
      });

      const keysToDelete = [];
      stream.on('data', (resultKeys) => {
        keysToDelete.push(...resultKeys);
      });

      await new Promise((resolve) => {
        stream.on('end', async () => {
          if (keysToDelete.length > 0) {
            await redisClient.del(...keysToDelete);
            logger.info(`Cache INVALIDATED [Redis]: ${keysToDelete.length} keys matching ${pattern}`);
          }
          resolve();
        });
        stream.on('error', (err) => {
          logger.warn(`Redis scanStream error matching ${pattern}: ${err.message}`);
          resolve();
        });
      });
    } catch (err) {
      logger.warn(`Redis delPattern error matching ${pattern}: ${err.message}`);
    }
  }
}

/**
 * Invalidate all product related caches (list, categories, details)
 */
async function invalidateProductCache(productId = null) {
  logger.info('Invalidating product caches', { productId });
  await Promise.all([
    del('shopflow:product:categories'),
    delPattern('shopflow:product:list:*'),
    productId ? del(`shopflow:product:detail:${productId}`) : delPattern('shopflow:product:detail:*'),
  ]);
}

// ──────────────────────────────────────────────
// Token & Session Revocation
// ──────────────────────────────────────────────

/**
 * Mark token as revoked (blacklisted)
 */
async function revokeToken(token, ttlSeconds = TTL.ACCESS_TOKEN) {
  const key = `shopflow:token:revoked:${token}`;
  await set(key, true, ttlSeconds);
  logger.info('Token revoked and blacklisted', { tokenKey: key.slice(0, 35) + '...' });
}

/**
 * Check if token is revoked
 */
async function isTokenRevoked(token) {
  const key = `shopflow:token:revoked:${token}`;
  const isRevoked = await get(key);
  return Boolean(isRevoked);
}

// ──────────────────────────────────────────────
// Helper: basic glob match for memory fallback
// ──────────────────────────────────────────────

function matchGlob(str, glob) {
  const regexStr = '^' + glob.replace(/\*/g, '.*') + '$';
  return new RegExp(regexStr).test(str);
}

module.exports = {
  get,
  set,
  del,
  delPattern,
  invalidateProductCache,
  revokeToken,
  isTokenRevoked,
  TTL,
};
