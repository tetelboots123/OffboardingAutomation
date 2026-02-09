const logger = require('./logger');

/**
 * Real ticket format (from HaloPSA "Fortify Request Management"):
 *
 *   Hi team,
 *   Please be informed of the following user exit details:
 *
 *   Exit Date: 9 Feb 2026
 *   Exit Time: 6PM QLD
 *   First Name: Sarah
 *   Last Name: Manatad
 *   Email Address: csm4@wingmangroup.com.au
 *   ActivTrack User: No
 *   DeskTime User: No
 *   Emails to be forwarded to: ClientSuccess@wingmangroup.com.au
 *   Mailbox access: Yes, we still need to access her emails
 */

const FIELD_PATTERNS = {
  firstName: /first\s*name\s*[:=]\s*(.+?)(?:\s+(?:last\s*name|email\s*(?:address)?|exit|activ|desk|phone|department|title)\s*[:=]|$)/i,
  lastName: /last\s*name\s*[:=]\s*(.+?)(?:\s+(?:first\s*name|email\s*(?:address)?|exit|activ|desk|phone|department|title)\s*[:=]|$)/i,
  email: [
    /email\s*(?:address)?\s*[:=]\s*([\w.+-]+@[\w.-]+\.\w+)/i,
  ],
  offboardDate: [
    /exit\s*date\s*[:=]\s*(.+?)(?:\s+(?:exit\s*time|first\s*name|last\s*name|email|phone)\s*[:=]|$)/i,
    /(\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})/i,
    /(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/i,
  ],
  exitTime: /exit\s*time\s*[:=]\s*(.+?)(?:\s+(?:first\s*name|last\s*name|email|phone)\s*[:=]|$)/i,
  forwardTo: [
    /(?:emails?\s*(?:to\s*be)?\s*forward(?:ed)?\s*to)\s*[:=]\s*([\w.+-]+@[\w.-]+\.\w+)/i,
    /forward(?:ing)?\s*(?:address|email|to)\s*[:=]\s*([\w.+-]+@[\w.-]+\.\w+)/i,
  ],
  mailboxAccess: /mailbox\s*access\s*[:=]\s*(.+?)(?:\s+(?:does|phone|forward|activ|desk)\s|$)/i,
  displayName: [
    /exit\s*user\s*[-–]\s*(.+?)\s*[-–]\s*\d/i,
  ],
};

function matchPattern(text, pattern) {
  if (Array.isArray(pattern)) {
    for (const regex of pattern) {
      const match = text.match(regex);
      if (match && match[1]) return match[1].trim();
    }
    return null;
  }
  const match = text.match(pattern);
  return match && match[1] ? match[1].trim() : null;
}

function parseTicketDescription(description) {
  const text = description
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

  const firstName = matchPattern(text, FIELD_PATTERNS.firstName);
  const lastName = matchPattern(text, FIELD_PATTERNS.lastName);
  const email = matchPattern(text, FIELD_PATTERNS.email);
  const offboardDate = matchPattern(text, FIELD_PATTERNS.offboardDate);
  const exitTime = matchPattern(text, FIELD_PATTERNS.exitTime);
  const forwardTo = matchPattern(text, FIELD_PATTERNS.forwardTo);
  const mailboxAccessRaw = matchPattern(text, FIELD_PATTERNS.mailboxAccess);

  let displayName = null;
  if (firstName && lastName) {
    displayName = `${firstName} ${lastName}`;
  } else if (firstName) {
    displayName = firstName;
  } else {
    displayName = matchPattern(text, FIELD_PATTERNS.displayName);
  }

  const mailboxAccess = mailboxAccessRaw
    ? /yes/i.test(mailboxAccessRaw)
    : false;

  if (!email) {
    logger.warn('Parser could not extract email from ticket description', {
      descriptionPreview: text.substring(0, 200),
    });
  }

  return { displayName, email, offboardDate, exitTime, forwardTo, mailboxAccess };
}

module.exports = { parseTicketDescription, FIELD_PATTERNS };
