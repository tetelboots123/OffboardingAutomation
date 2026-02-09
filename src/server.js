const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const config = require('./config');
const logger = require('./utils/logger');
const socketTransport = require('./utils/logStream');
const { parseTicketDescription } = require('./utils/parser');
const haloService = require('./services/haloService');
const graphService = require('./services/graphService');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

socketTransport.setIO(io);

io.on('connection', (socket) => {
  logger.info('Client connected to log stream');
  socket.on('disconnect', () => {
    logger.info('Client disconnected from log stream');
  });
});

// GET /api/ticket/:id - Verify a ticket exists in HaloPSA
app.get('/api/ticket/:id', async (req, res) => {
  try {
    const ticket = await haloService.searchTicketById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const description = ticket.details || ticket.description || '';
    const parsed = parseTicketDescription(description);

    res.json({
      ticket: {
        id: ticket.id,
        summary: ticket.summary,
        status: ticket.status_name || ticket.status?.name || 'Unknown',
        description,
        tickettype: ticket.tickettype_name || ticket.tickettype?.name || 'Unknown',
      },
      parsed,
    });
  } catch (err) {
    logger.error('Failed to search ticket', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// GET /api/user/:email - Preview/lookup user in Entra ID
app.get('/api/user/:email', async (req, res) => {
  try {
    const user = await graphService.lookupUser(req.params.email);
    if (!user) {
      return res.status(404).json({ error: 'User not found in Entra ID' });
    }

    const licenses = await graphService.getUserLicenseDetails(user.id);

    res.json({
      id: user.id,
      displayName: user.displayName,
      mail: user.mail,
      userPrincipalName: user.userPrincipalName,
      jobTitle: user.jobTitle,
      department: user.department,
      licenses,
    });
  } catch (err) {
    logger.error('Failed to lookup user', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// POST /api/offboard - Execute offboarding
app.post('/api/offboard', async (req, res) => {
  const { email, displayName, ticketId } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  logger.info('=== OFFBOARDING INITIATED FROM WEB UI ===', { email, displayName, ticketId });

  try {
    // Step 1: Verify ticket exists if ticketId provided
    if (ticketId) {
      logger.info(`Verifying HaloPSA ticket ${ticketId} exists`);
      const ticket = await haloService.searchTicketById(ticketId);
      if (!ticket) {
        logger.error(`Ticket ${ticketId} not found - aborting offboarding`);
        return res.status(404).json({ error: `Ticket ${ticketId} not found in HaloPSA. Offboarding aborted.` });
      }
      logger.info(`Ticket ${ticketId} verified`, { summary: ticket.summary });
    }

    // Step 2: Run offboarding
    const result = await graphService.offboardUser(email, displayName);

    if (!result.success) {
      logger.error('Offboarding failed', { error: result.error });
      return res.status(400).json(result);
    }

    logger.info('=== OFFBOARDING COMPLETE ===', { email });
    res.json(result);
  } catch (err) {
    logger.error('Offboarding error', { error: err.message });
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/forward-email - Set up email forwarding (must run BEFORE offboarding)
app.post('/api/forward-email', async (req, res) => {
  const { email, forwardTo } = req.body;

  if (!email || !forwardTo) {
    return res.status(400).json({ error: 'Both email and forwardTo are required' });
  }

  try {
    const user = await graphService.lookupUser(email);
    if (!user) {
      return res.status(404).json({ error: `User not found: ${email}` });
    }

    await graphService.setupEmailForwarding(user.id, forwardTo);
    res.json({ success: true, message: `Forwarding set: ${email} → ${forwardTo}` });
  } catch (err) {
    logger.error('Failed to set up email forwarding', { error: err.message });
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/mailbox-delegate - Grant mailbox access (must run BEFORE offboarding)
app.post('/api/mailbox-delegate', async (req, res) => {
  const { email, delegateTo } = req.body;

  if (!email || !delegateTo) {
    return res.status(400).json({ error: 'Both email and delegateTo are required' });
  }

  try {
    const user = await graphService.lookupUser(email);
    if (!user) {
      return res.status(404).json({ error: `User not found: ${email}` });
    }

    await graphService.grantMailboxAccess(user.id, delegateTo);
    res.json({ success: true, message: `Mailbox access granted: ${delegateTo} → ${email}` });
  } catch (err) {
    logger.error('Failed to grant mailbox access', { error: err.message });
    res.status(500).json({ success: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  logger.info(`Offboarding Web UI backend running on port ${PORT}`);
});
