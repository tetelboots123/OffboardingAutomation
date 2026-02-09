const cron = require('node-cron');
const config = require('./config');
const logger = require('./utils/logger');
const { parseTicketDescription } = require('./utils/parser');
const { isProcessed, markProcessed } = require('./utils/tracker');
const haloService = require('./services/haloService');
const graphService = require('./services/graphService');

let isRunning = false;

async function processOffboardingTickets() {
  if (isRunning) {
    logger.warn('Previous poll cycle still running, skipping this cycle');
    return;
  }

  isRunning = true;
  logger.info('Poll cycle started');

  try {
    const tickets = await haloService.getOffboardingTickets();

    if (tickets.length === 0) {
      logger.info('No offboarding tickets found');
      return;
    }

    for (const ticket of tickets) {
      const ticketId = ticket.id;

      if (isProcessed(ticketId)) {
        logger.debug(`Ticket ${ticketId} already processed, skipping`);
        continue;
      }

      logger.info(`Processing ticket ${ticketId}`, { summary: ticket.summary });

      try {
        const description = ticket.details || ticket.description || '';
        const parsed = parseTicketDescription(description);

        if (!parsed.email) {
          logger.error(`Could not extract email from ticket ${ticketId}`, {
            description: description.substring(0, 300),
          });
          markProcessed(ticketId, { status: 'failed', error: 'Email not found in description' });
          continue;
        }

        logger.info(`Parsed ticket ${ticketId}`, parsed);

        if (parsed.offboardDate) {
          const offboardTime = new Date(parsed.offboardDate);
          if (!isNaN(offboardTime.getTime()) && offboardTime > new Date()) {
            logger.info(`Ticket ${ticketId} offboarding date is in the future, skipping`, {
              offboardDate: parsed.offboardDate,
            });
            continue;
          }
        }

        const result = await graphService.offboardUser(parsed.email, parsed.displayName);

        if (!result.success) {
          logger.error(`Offboarding failed for ticket ${ticketId}`, { error: result.error });
          markProcessed(ticketId, {
            status: 'failed',
            email: parsed.email,
            error: result.error,
          });
          continue;
        }

        try {
          await haloService.updateTicket(ticketId, {
            // NOTE: Replace status_id with your HaloPSA "Completed" status ID
            // Check your HaloPSA instance configuration for the correct value
            status_id: 9,
          });
        } catch (updateErr) {
          logger.warn(`Offboarding succeeded but failed to update HaloPSA ticket ${ticketId}`, {
            error: updateErr.message,
          });
        }

        markProcessed(ticketId, { status: 'success', email: parsed.email });
        logger.info(`Ticket ${ticketId} processed successfully`);
      } catch (err) {
        logger.error(`Error processing ticket ${ticketId}`, {
          error: err.message,
          stack: err.stack,
        });
        markProcessed(ticketId, {
          status: 'error',
          error: err.message,
        });
      }
    }
  } catch (err) {
    logger.error('Poll cycle failed', { error: err.message, stack: err.stack });
  } finally {
    isRunning = false;
    logger.info('Poll cycle finished');
  }
}

logger.info('Offboarding Automation starting', {
  pollCron: config.scheduler.pollCron,
  haloBaseUrl: config.halo.baseUrl,
});

if (!cron.validate(config.scheduler.pollCron)) {
  logger.error(`Invalid cron expression: ${config.scheduler.pollCron}`);
  process.exit(1);
}

processOffboardingTickets();

const task = cron.schedule(config.scheduler.pollCron, processOffboardingTickets);

process.on('SIGINT', () => {
  logger.info('Received SIGINT, shutting down');
  task.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  logger.info('Received SIGTERM, shutting down');
  task.stop();
  process.exit(0);
});
