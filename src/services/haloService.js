const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');

let tokenCache = { accessToken: null, expiresAt: 0 };

async function getAccessToken() {
  if (tokenCache.accessToken && Date.now() < tokenCache.expiresAt - 60000) {
    return tokenCache.accessToken;
  }

  logger.info('Requesting new HaloPSA access token');

  const params = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.halo.clientId,
    client_secret: config.halo.clientSecret,
    scope: config.halo.scope,
  });

  let response;
  try {
    response = await axios.post(config.halo.authUrl, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
  } catch (err) {
    logger.error('HaloPSA auth failed', {
      status: err.response?.status,
      responseData: err.response?.data,
      authUrl: config.halo.authUrl,
    });
    throw err;
  }

  const { access_token, expires_in } = response.data;
  tokenCache = {
    accessToken: access_token,
    expiresAt: Date.now() + expires_in * 1000,
  };

  logger.info('HaloPSA access token obtained', { expiresIn: expires_in });
  return access_token;
}

async function apiClient() {
  const token = await getAccessToken();
  return axios.create({
    baseURL: `${config.halo.baseUrl}/api`,
    headers: { Authorization: `Bearer ${token}` },
    timeout: 30000,
  });
}

async function withRetry(fn, { retries = 3, delay = 1000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err.response?.status;
      if (attempt === retries || (status && status < 500 && status !== 429)) {
        throw err;
      }
      const wait = delay * Math.pow(2, attempt - 1);
      logger.warn(`HaloPSA request failed (attempt ${attempt}/${retries}), retrying in ${wait}ms`, {
        error: err.message,
        status,
      });
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

async function getOffboardingTickets() {
  const client = await apiClient();

  return withRetry(async () => {
    const response = await client.get('/tickets', {
      params: {
        page_size: 50,
        page_no: 1,
        search: config.halo.ticketType,
      },
    });

    const tickets = response.data.tickets || response.data || [];
    logger.info(`Fetched ${tickets.length} tickets from HaloPSA`);
    return tickets;
  });
}

async function updateTicket(ticketId, updates) {
  const client = await apiClient();

  return withRetry(async () => {
    const response = await client.post('/tickets', [
      {
        id: ticketId,
        ...updates,
      },
    ]);

    logger.info(`Updated HaloPSA ticket ${ticketId}`, { updates });
    return response.data;
  });
}

async function searchTicketById(ticketId) {
  const client = await apiClient();

  return withRetry(async () => {
    try {
      const response = await client.get(`/tickets/${ticketId}`);
      logger.info(`Found HaloPSA ticket ${ticketId}`);
      return response.data;
    } catch (err) {
      if (err.response?.status === 404) {
        logger.warn(`Ticket ${ticketId} not found in HaloPSA`);
        return null;
      }
      throw err;
    }
  });
}

module.exports = { getOffboardingTickets, updateTicket, searchTicketById };
