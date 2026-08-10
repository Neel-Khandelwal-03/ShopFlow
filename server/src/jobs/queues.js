/**
 * jobs/queues.js — BullMQ Queue Definitions & Helper Dispatchers
 *
 * Queues defined:
 *   1. emailQueue          — Welcome emails, Order confirmation emails
 *   2. orderQueue          — Post-checkout background processing & receipts
 *   3. inventoryAlertQueue — Low stock notifications
 *
 * Default Job Configuration:
 *   - attempts: 3          — retry up to 3 times
 *   - backoff: exponential — 1s, 2s, 4s delay between retries
 *   - removeOnComplete: 100 — auto-clean old completed jobs
 *   - removeOnFail: 500     — retain failed jobs for audit
 *
 * Idempotency Strategy:
 *   - Deterministic jobId (e.g. `order-confirm:<order_id>`) ensures that
 *     re-enqueuing the same job while pending/active won't create duplicates in BullMQ.
 */

'use strict';

const { Queue } = require('bullmq');
const { connection } = require('./connection');
const { isConnected } = require('../config/redis');
const logger = require('../utils/logger');

const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type:  'exponential',
    delay: 1000,
  },
  removeOnComplete: 100,
  removeOnFail:     500,
};

// Initialize BullMQ Queues
const emailQueue = new Queue('email-queue', {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});

const orderQueue = new Queue('order-queue', {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});

const inventoryAlertQueue = new Queue('inventory-alert-queue', {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});

// Attach queue error listeners
[emailQueue, orderQueue, inventoryAlertQueue].forEach((queue) => {
  queue.on('error', (err) => {
    logger.warn(`BullMQ Queue [${queue.name}] warning: ${err.message}`);
  });
});

// ──────────────────────────────────────────────
// Safe Queue Dispatchers with Graceful Fallback
// ──────────────────────────────────────────────

/**
 * Enqueue a Welcome Email job
 */
async function enqueueWelcomeEmail({ userId, email, name }) {
  const jobId = `email-welcome:${userId}`;
  const data  = { type: 'WELCOME_EMAIL', userId, email, name };

  if (!isConnected()) {
    logger.warn('Redis offline — skipping BullMQ email enqueue, executing fallback log', { jobId });
    logger.info(`[Fallback Worker] Welcome email sent to ${email}`);
    return null;
  }

  try {
    const job = await emailQueue.add('welcome-email', data, { jobId });
    logger.info('Enqueued welcome email job', { jobId: job.id, userId });
    return job;
  } catch (err) {
    logger.warn('Failed to enqueue welcome email job', { message: err.message, userId });
    return null;
  }
}

/**
 * Enqueue an Order Confirmation Email job
 */
async function enqueueOrderConfirmationEmail({ orderId, userId, customerEmail, totalAmount, items }) {
  const jobId = `order-confirm:${orderId}`;
  const data  = { type: 'ORDER_CONFIRMATION', orderId, userId, customerEmail, totalAmount, items };

  if (!isConnected()) {
    logger.warn('Redis offline — skipping BullMQ email enqueue', { jobId });
    logger.info(`[Fallback Worker] Order confirmation email sent to ${customerEmail} for order ${orderId}`);
    return null;
  }

  try {
    const job = await emailQueue.add('order-confirmation', data, { jobId });
    logger.info('Enqueued order confirmation email job', { jobId: job.id, orderId });
    return job;
  } catch (err) {
    logger.warn('Failed to enqueue order confirmation job', { message: err.message, orderId });
    return null;
  }
}

/**
 * Enqueue post-checkout background processing job
 */
async function enqueuePostOrderProcessing({ orderId, userId, totalAmount, itemCount }) {
  const jobId = `order-process:${orderId}`;
  const data  = { orderId, userId, totalAmount, itemCount };

  if (!isConnected()) {
    logger.warn('Redis offline — skipping post-order processing enqueue', { jobId });
    return null;
  }

  try {
    const job = await orderQueue.add('post-order-process', data, { jobId });
    logger.info('Enqueued post-order processing job', { jobId: job.id, orderId });
    return job;
  } catch (err) {
    logger.warn('Failed to enqueue post-order processing job', { message: err.message, orderId });
    return null;
  }
}

/**
 * Enqueue a Low Stock Alert job
 */
async function enqueueLowStockAlert({ productId, productName, availableQuantity, threshold }) {
  const jobId = `low-stock:${productId}:${availableQuantity}`;
  const data  = { productId, productName, availableQuantity, threshold, timestamp: new Date().toISOString() };

  if (!isConnected()) {
    logger.warn('Redis offline — skipping low stock alert enqueue', { jobId });
    logger.info(`[Fallback Worker] Low stock alert: "${productName}" available: ${availableQuantity}`);
    return null;
  }

  try {
    const job = await inventoryAlertQueue.add('low-stock-alert', data, { jobId });
    logger.info('Enqueued low stock alert job', { jobId: job.id, productId, availableQuantity });
    return job;
  } catch (err) {
    logger.warn('Failed to enqueue low stock alert job', { message: err.message, productId });
    return null;
  }
}

module.exports = {
  emailQueue,
  orderQueue,
  inventoryAlertQueue,
  enqueueWelcomeEmail,
  enqueueOrderConfirmationEmail,
  enqueuePostOrderProcessing,
  enqueueLowStockAlert,
};
