/**
 * jobs/workers/email.worker.js — Worker for Email Queue
 *
 * Process welcome emails & order confirmation emails idempotently.
 */

'use strict';

const { Worker } = require('bullmq');
const { connection } = require('../connection');
const logger = require('../../utils/logger');

// Record of processed jobs for worker-level idempotency checks
const processedEmailJobs = new Set();

function createEmailWorker() {
  const worker = new Worker('email-queue', async (job) => {
    logger.info(`[Email Worker] Processing job ${job.id} (${job.name})`, { data: job.data });

    // Worker-level Idempotency Check
    if (processedEmailJobs.has(job.id)) {
      logger.info(`[Email Worker] Job ${job.id} already processed — skipping duplicate execution`);
      return { status: 'SKIPPED_DUPLICATE', jobId: job.id };
    }

    const { type } = job.data;

    switch (type) {
      case 'WELCOME_EMAIL': {
        const { email, name } = job.data;
        logger.info(`[Email Worker] Sending Welcome Email to ${name} <${email}>`);
        // Simulated email sending execution
        processedEmailJobs.add(job.id);
        return { status: 'SENT', type, email };
      }

      case 'ORDER_CONFIRMATION': {
        const { orderId, customerEmail, totalAmount } = job.data;
        logger.info(`[Email Worker] Sending Order Confirmation for Order ${orderId} ($${totalAmount}) to ${customerEmail}`);
        // Simulated email sending execution
        processedEmailJobs.add(job.id);
        return { status: 'SENT', type, orderId, email: customerEmail };
      }

      default:
        throw new Error(`Unknown email job type: ${type}`);
    }
  }, {
    connection,
    concurrency: 5,
  });

  return worker;
}

module.exports = { createEmailWorker, processedEmailJobs };
