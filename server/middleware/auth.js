const prisma = require('../config/prisma');
const logger = require('../config/logger');
const { getDemoUserById } = require('../shared/demoUsers');
const { verifyAccess, guestFromPayload } = require('../config/authTokens');

const SAFE_USER_FIELDS = { id: true, name: true, email: true, role: true, city: true, phone: true, smsAlertsEnabled: true, createdAt: true };

/**
 * Resolve the user a verified token belongs to.
 * @returns {Promise<{ user?: object, error?: { status, code, message } }>}
 */
async function resolveUser(decoded) {
  const demo = getDemoUserById(decoded.userId);
  if (demo) return { user: demo };

  const guest = guestFromPayload(decoded);
  if (guest) return { user: guest };

  try {
    const user = await prisma.user.findUnique({ where: { id: decoded.userId }, select: SAFE_USER_FIELDS });
    if (user && !user.email.endsWith('@deleted.civicax')) return { user };
    return { error: { status: 401, code: 'USER_NOT_FOUND', message: 'Account no longer exists' } };
  } catch (dbErr) {
    logger.warn(`[Auth] DB unavailable while resolving user: ${dbErr.message}`);
    return { error: { status: 503, code: 'AUTH_SERVICE_UNAVAILABLE', message: 'Account service is temporarily unavailable' } };
  }
}

function bearer(req) {
  const h = req.headers.authorization;
  return h && h.startsWith('Bearer ') ? h.slice(7) : null;
}

/** Require a valid access token; attaches req.user. */
const authenticate = async (req, res, next) => {
  const token = bearer(req);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Authentication required', code: 'UNAUTHORIZED' });
  }
  let decoded;
  try {
    decoded = verifyAccess(token);
  } catch (err) {
    const expired = err.name === 'TokenExpiredError';
    return res.status(401).json({
      success: false,
      error: expired ? 'Session expired' : 'Invalid token',
      code: expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
    });
  }
  const { user, error } = await resolveUser(decoded);
  if (error) return res.status(error.status).json({ success: false, error: error.message, code: error.code });
  req.user = user;
  return next();
};

/** Attach req.user when a valid token is present; never rejects. */
const optionalAuth = async (req, _res, next) => {
  const token = bearer(req);
  if (token) {
    try {
      const { user } = await resolveUser(verifyAccess(token));
      if (user) req.user = user;
    } catch (_) { /* anonymous */ }
  }
  next();
};

module.exports = { authenticate, optionalAuth, resolveUser, SAFE_USER_FIELDS };
