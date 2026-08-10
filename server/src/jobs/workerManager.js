/**
 * jobs/workerManager.js — Worker Lifecycle & Graceful Shutdown Manager
 */

'use strict';

const { createEmailWorker }          = require('./workers/email.worker');
const { createOrderWorker }          = require('./workers/order.worker');
const { createInventoryAlertWorker } = require('./workers/inventoryAlert.worker');
const { isConnected }                = require('../config/redis');
const logger                         = require('../utils/logger');

let activeWorkers = [];

function startWorkers() {
  if (!isConnected()) {
    logger.warn('Redis is not connected — skipping BullMQ worker initialization');
    return [];
  }

  try {
    const emailWorker          = createEmailWorker();
    const orderWorker          = createOrderWorker();
    const inventoryAlertWorker = createInventoryAlertWorker();

    activeWorkers = [emailWorker, orderWorker, inventoryAlertWorker];

    activeWorkers.forEach((worker) => {
      worker.on('completed', (job, returnvalue) => {
        logger.info(`BullMQ Worker [${worker.name}] Job ${job.id} completed successfully`, { returnvalue });
      });

      worker.on('failed', (job, err) => {
        logger.error(`BullMQ Worker [${worker.name}] Job ${job ? job.id : 'unknown'} failed`, {
          attemptsMade: job ? job.attemptsMade : 0,
          errorMessage: err.message,
        });
      });

      worker.on('error', (err) => {
        logger.warn(`BullMQ Worker [${worker.name}] error: ${err.message}`);
      });
    });

    logger.info(`BullMQ Workers started (${activeWorkers.length} workers active, concurrency=5)`);
    return activeWorkers;
  } catch (err) {
    logger.warn('Failed to start BullMQ workers', { message: err.message });
    return [];
  }
}

async function shutdownWorkers() {
  if (activeWorkers.length === 0) return;

  logger.info('Shutting down BullMQ workers gracefully...');
  await Promise.all(activeWorkers.map((w) => w.close()));
  activeWorkers = [];
  logger.info('All BullMQ workers shut down cleanly');
}

module.exports = { startWorkers, shutdownWorkers };
