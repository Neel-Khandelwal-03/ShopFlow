/**
 * jobs/workers/order.worker.js — Worker for Order Post-Processing Queue
 */

'use strict';

const { Worker } = require('bullmq');
const { connection } = require('../connection');
const logger = require('../../utils/logger');

const processedOrderJobs = new Set();

function createOrderWorker() {
  const worker = new Worker('order-queue', async (job) => {
    logger.info(`[Order Worker] Processing post-order job ${job.id}`, { data: job.data });

    if (processedOrderJobs.has(job.id)) {
      logger.info(`[Order Worker] Job ${job.id} already processed — skipping duplicate`);
      return { status: 'SKIPPED_DUPLICATE', jobId: job.id };
    }

    const { orderId, totalAmount, itemCount } = job.data;

    // Simulate background receipt generation / analytics aggregation
    logger.info(`[Order Worker] Completed background processing for Order ${orderId}: ${itemCount} items, total $${totalAmount}`);
    processedOrderJobs.add(job.id);

    return { status: 'PROCESSED', orderId };
  }, {
    connection,
    concurrency: 5,
  });

  return worker;
}

module.exports = { createOrderWorker, processedOrderJobs };
