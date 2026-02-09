const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');

let tokenCache = { accessToken: null, expiresAt: 0 };

async function getAccessToken() {
  if (tokenCache.accessToken && Date.now() < tokenCache.expiresAt - 60000) {
    return tokenCache.accessToken;
  }

  logger.info('Requesting new Microsoft Graph access token');

  const tokenUrl = `https://login.microsoftonline.com/${config.graph.tenantId}/oauth2/v2.0/token`;
  const params = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.graph.clientId,
    client_secret: config.graph.clientSecret,
    scope: config.graph.scope,
  });

  const response = await axios.post(tokenUrl, params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  const { access_token, expires_in } = response.data;
  tokenCache = {
    accessToken: access_token,
    expiresAt: Date.now() + expires_in * 1000,
  };

  logger.info('Microsoft Graph access token obtained', { expiresIn: expires_in });
  return access_token;
}

async function apiClient() {
  const token = await getAccessToken();
  return axios.create({
    baseURL: config.graph.baseUrl,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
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
      logger.warn(`Graph request failed (attempt ${attempt}/${retries}), retrying in ${wait}ms`, {
        error: err.message,
        status,
      });
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

async function lookupUser(email) {
  const client = await apiClient();
  return withRetry(async () => {
    try {
      const response = await client.get(`/users/${encodeURIComponent(email)}`);
      logger.info('Found user in Entra ID', { email, id: response.data.id });
      return response.data;
    } catch (err) {
      if (err.response?.status === 404) {
        logger.warn(`User not found in Entra ID: ${email}`);
        return null;
      }
      throw err;
    }
  });
}

async function prependDisplayName(userId, currentDisplayName) {
  if (currentDisplayName.startsWith('z-')) {
    logger.info('Display name already has z- prefix, skipping', { userId, currentDisplayName });
    return;
  }

  const newDisplayName = `z-${currentDisplayName}`;
  const client = await apiClient();

  await withRetry(async () => {
    await client.patch(`/users/${userId}`, { displayName: newDisplayName });
  });

  logger.info('Updated display name', { userId, from: currentDisplayName, to: newDisplayName });
}

async function getUserLicenseDetails(userId) {
  const client = await apiClient();
  return withRetry(async () => {
    const response = await client.get(`/users/${userId}/licenseDetails`);
    const licenses = response.data.value || [];
    logger.info(`User has ${licenses.length} license(s)`, { userId });
    return licenses.map((lic) => ({
      skuId: lic.skuId,
      skuPartNumber: lic.skuPartNumber,
    }));
  });
}

async function getUserLicenseSkuIds(userId) {
  const licenses = await getUserLicenseDetails(userId);
  return licenses.map((lic) => lic.skuId);
}

async function removeAllLicenses(userId, skuIds) {
  if (skuIds.length === 0) {
    logger.info('No licenses to remove', { userId });
    return;
  }

  const client = await apiClient();
  await withRetry(async () => {
    await client.post(`/users/${userId}/assignLicense`, {
      addLicenses: [],
      removeLicenses: skuIds,
    });
  });

  logger.info(`Removed ${skuIds.length} license(s) from user`, { userId, skuIds });
}

async function softDeleteUser(userId) {
  const client = await apiClient();
  await withRetry(async () => {
    await client.delete(`/users/${userId}`);
  });

  logger.info('Soft-deleted user (30-day recovery window)', { userId });
}

async function setupEmailForwarding(userId, forwardToEmail) {
  logger.info('Setting up email forwarding', { userId, forwardTo: forwardToEmail });
  const client = await apiClient();

  await withRetry(async () => {
    await client.post(`/users/${userId}/mailFolders/inbox/messageRules`, {
      displayName: 'Offboarding - Forward all emails',
      isEnabled: true,
      sequence: 1,
      conditions: {},
      actions: {
        forwardTo: [
          { emailAddress: { address: forwardToEmail } },
        ],
        stopProcessingRules: true,
      },
    });
  });

  logger.info('Email forwarding rule created', { userId, forwardTo: forwardToEmail });
}

async function grantMailboxAccess(userId, delegateEmail) {
  logger.info('Granting mailbox access', { userId, delegateTo: delegateEmail });
  const client = await apiClient();

  const delegateUser = await lookupUser(delegateEmail);
  if (!delegateUser) {
    throw new Error(`Delegate user not found: ${delegateEmail}`);
  }

  await withRetry(async () => {
    await client.post(`/users/${userId}/mailFolders/inbox/permissions`, {
      isAllowed: true,
      emailAddress: { address: delegateEmail },
      role: 'editor',
    });
  });

  logger.info('Mailbox access granted', { userId, delegateTo: delegateEmail, role: 'editor (manage & read)' });
}

async function offboardUser(email, displayName) {
  logger.info('Starting offboarding for user', { email, displayName });

  const user = await lookupUser(email);
  if (!user) {
    return { success: false, error: `User not found: ${email}` };
  }

  const userId = user.id;

  await prependDisplayName(userId, user.displayName);

  const skuIds = await getUserLicenseSkuIds(userId);
  await removeAllLicenses(userId, skuIds);

  await softDeleteUser(userId);

  logger.info('Offboarding completed successfully', { email, userId });
  return { success: true };
}

module.exports = {
  lookupUser,
  prependDisplayName,
  getUserLicenseDetails,
  getUserLicenseSkuIds,
  removeAllLicenses,
  softDeleteUser,
  setupEmailForwarding,
  grantMailboxAccess,
  offboardUser,
};
