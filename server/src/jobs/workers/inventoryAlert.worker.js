/**
 * jobs/workers/inventoryAlert.worker.js — Worker for Low Stock Alert Queue
 */

'use strict';

const { Worker } = require('bullmq');
const { connection } = require('../connection');
const logger = require('../../utils/logger');

const processedAlertJobs = new Set();

function createInventoryAlertWorker() {
  const worker = new Worker('inventory-alert-queue', async (job) => {
    logger.info(`[Inventory Alert Worker] Processing low stock job ${job.id}`, { data: job.data });

    if (processedAlertJobs.has(job.id)) {
      logger.info(`[Inventory Alert Worker] Alert ${job.id} already dispatched — skipping duplicate`);
      return { status: 'SKIPPED_DUPLICATE', jobId: job.id };
    }

    const { productId, productName, availableQuantity, threshold } = job.data;

    logger.warn(`[Inventory Alert Worker] ALERT: Product "${productName}" (ID: ${productId}) is low on stock! Available: ${availableQuantity}, Threshold: ${threshold}`);
    processedAlertJobs.add(job.id);

    return { status: 'ALERT_DISPATCHED', productId, availableQuantity };
  }, {
    connection,
    concurrency: 5,
  });

  return worker;
}

module.exports = { createInventoryAlertWorker, processedAlertJobs };
