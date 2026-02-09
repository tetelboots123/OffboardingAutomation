const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const required = [
  'HALO_BASE_URL',
  'HALO_AUTH_URL',
  'HALO_CLIENT_ID',
  'HALO_CLIENT_SECRET',
  'GRAPH_TENANT_ID',
  'GRAPH_CLIENT_ID',
  'GRAPH_CLIENT_SECRET',
];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

module.exports = {
  halo: {
    baseUrl: process.env.HALO_BASE_URL,
    authUrl: process.env.HALO_AUTH_URL,
    clientId: process.env.HALO_CLIENT_ID,
    clientSecret: process.env.HALO_CLIENT_SECRET,
    scope: process.env.HALO_SCOPE || 'all:standard',
    ticketType: process.env.HALO_TICKET_TYPE || 'Fortify Request Management',
  },
  graph: {
    tenantId: process.env.GRAPH_TENANT_ID,
    clientId: process.env.GRAPH_CLIENT_ID,
    clientSecret: process.env.GRAPH_CLIENT_SECRET,
    scope: process.env.GRAPH_SCOPE || 'https://graph.microsoft.com/.default',
    baseUrl: 'https://graph.microsoft.com/v1.0',
  },
  scheduler: {
    pollCron: process.env.POLL_CRON || '*/5 * * * *',
  },
  logLevel: process.env.LOG_LEVEL || 'info',
};
