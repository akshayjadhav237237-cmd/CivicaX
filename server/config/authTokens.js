/**
 * authTokens.js — JWT issuing/verification and the refresh-cookie policy.
 *
 * Token payload: { sub, role, guest? }
 *  - `guest` carries a minimal citizen profile for accounts created while the
 *    database was unreachable. Such sessions are always role "citizen", so a
 *    database outage can never be used to obtain an elevated role.
 */
const jwt = require('jsonwebtoken');
const logger = require('./logger');

const DEV_ACCESS_SECRET = 'civicax_dev_secret_key_2026_secure';
const DEV_REFRESH_SECRET = 'civicax_dev_refresh_secret_key_2026_secure';

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || !process.env.JWT_REFRESH_SECRET)) {
  logger.warn('[Auth] JWT_SECRET / JWT_REFRESH_SECRET are not set — using development secrets. Set them in production!');
}

const accessSecret = () => process.env.JWT_SECRET || DEV_ACCESS_SECRET;
const refreshSecret = () => process.env.JWT_REFRESH_SECRET || DEV_REFRESH_SECRET;

const ACCESS_TTL = process.env.JWT_ACCESS_TTL || '30m';
const REFRESH_TTL_DAYS = 7;

function payloadFor(user) {
  const p = { sub: user.id, role: user.role };
  if (user.isGuest) p.guest = { name: user.name, email: user.email, city: user.city || null };
  return p;
}

function issueTokens(user) {
  const payload = payloadFor(user);
  return {
    accessToken: jwt.sign(payload, accessSecret(), { expiresIn: ACCESS_TTL }),
    refreshToken: jwt.sign({ ...payload, typ: 'refresh' }, refreshSecret(), { expiresIn: `${REFRESH_TTL_DAYS}d` }),
  };
}

function verifyAccess(token) {
  const d = jwt.verify(token, accessSecret());
  return { ...d, userId: d.sub ?? d.userId }; // userId: tokens issued before v2
}

function verifyRefresh(token) {
  const d = jwt.verify(token, refreshSecret());
  return { ...d, userId: d.sub ?? d.userId };
}

/**
 * Refresh cookie. The SPA (GitHub Pages) and API (Render) live on different sites,
 * so in production the cookie must be SameSite=None; Secure to be sent at all.
 */
function refreshCookieOptions() {
  const crossSite = process.env.NODE_ENV === 'production' || process.env.COOKIE_CROSS_SITE === 'true';
  return {
    httpOnly: true,
    secure: crossSite,
    sameSite: crossSite ? 'none' : 'lax',
    path: '/api/v1/auth',
    maxAge: REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

function setRefreshCookie(res, refreshToken) {
  res.cookie('refreshToken', refreshToken, refreshCookieOptions());
}

function clearRefreshCookie(res) {
  const { maxAge: _m, ...opts } = refreshCookieOptions();
  res.clearCookie('refreshToken', opts);
  res.clearCookie('refreshToken'); // legacy cookie set on path "/"
}

/** Guest (offline-created) user rebuilt from a token payload. */
function guestFromPayload(decoded) {
  if (!decoded?.guest) return null;
  return {
    id: decoded.userId,
    name: decoded.guest.name,
    email: decoded.guest.email,
    city: decoded.guest.city,
    role: 'citizen',
    isGuest: true,
  };
}

module.exports = {
  issueTokens,
  verifyAccess,
  verifyRefresh,
  setRefreshCookie,
  clearRefreshCookie,
  refreshCookieOptions,
  guestFromPayload,
};
