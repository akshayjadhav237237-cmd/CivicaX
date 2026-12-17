/**
 * Auth routes — register, login, refresh, logout, me
 * Responses: { success, data, message } on success / { success: false, error, code, field? } on failure
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { authenticate, resolveUser, SAFE_USER_FIELDS } = require('../middleware/auth');
const logger = require('../config/logger');
const prisma = require('../config/prisma');
const { getDemoUserByEmail, checkDemoPassword } = require('../shared/demoUsers');
const {
  issueTokens, verifyRefresh, setRefreshCookie, clearRefreshCookie,
} = require('../config/authTokens');

const router = express.Router();

// ── Validation ────────────────────────────────────────────────────────────────
const email = z.string().trim().toLowerCase().email('Enter a valid email address');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
  email,
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long')
    .regex(/[A-Za-z]/, 'Password must contain a letter')
    .regex(/[0-9]/, 'Password must contain a number'),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  officialId: z.string().trim().max(50).optional().or(z.literal('')),
});

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
});

function validationError(res, error) {
  const issue = error.issues[0];
  return res.status(400).json({
    success: false,
    error: issue.message,
    field: issue.path?.[0] ?? null,
    code: 'VALIDATION_ERROR',
  });
}

// ── Brute-force protection: 10 failed attempts per IP+email per 15 min ────────
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const failures = new Map();

function failKey(req, mail) {
  return `${req.ip}|${mail}`;
}
function isLocked(key) {
  const f = failures.get(key);
  if (!f) return false;
  if (Date.now() - f.first > FAIL_WINDOW_MS) { failures.delete(key); return false; }
  return f.count >= MAX_FAILS;
}
function recordFailure(key) {
  const f = failures.get(key);
  if (!f || Date.now() - f.first > FAIL_WINDOW_MS) failures.set(key, { count: 1, first: Date.now() });
  else f.count += 1;
  if (failures.size > 10000) failures.delete(failures.keys().next().value);
}

function sendSession(res, user, status = 200, message = 'Login successful') {
  const { accessToken, refreshToken } = issueTokens(user);
  setRefreshCookie(res, refreshToken);
  const { passwordHash: _ph, ...safeUser } = user;
  return res.status(status).json({ success: true, data: { user: safeUser, accessToken }, message });
}

const isDbDown = (err) => /Can't reach database|ECONNREFUSED|P1001|P1002|P1017|timed out|connect/i.test(err?.message || '');

/**
 * POST /api/v1/auth/register
 * Body: { name, email, password, city?, phone?, officialId? }
 * A whitelisted, active officialId grants the government role; everyone else is a citizen.
 */
router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body || {});
  if (!parsed.success) return validationError(res, parsed.error);
  const { name, email: mail, password, city, phone, officialId } = parsed.data;

  if (getDemoUserByEmail(mail)) {
    return res.status(409).json({ success: false, error: 'This email is reserved for a demo account', field: 'email', code: 'EMAIL_TAKEN' });
  }

  try {
    const existing = await prisma.user.findUnique({ where: { email: mail } });
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists', field: 'email', code: 'EMAIL_TAKEN' });
    }

    let role = 'citizen';
    if (officialId) {
      const whitelisted = await prisma.whitelistedOfficial.findFirst({ where: { officialId, isActive: true } });
      if (!whitelisted) {
        return res.status(400).json({ success: false, error: 'Official ID not recognised. Leave it blank to register as a citizen.', field: 'officialId', code: 'OFFICIAL_ID_INVALID' });
      }
      role = 'government';
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { name, email: mail, passwordHash, role, city: city || null, phone: phone || null },
      select: SAFE_USER_FIELDS,
    });
    logger.info(`[Auth] Registered ${mail} as ${role}`);
    return sendSession(res, user, 201, 'Account created');
  } catch (err) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ success: false, error: 'An account with this email already exists', field: 'email', code: 'EMAIL_TAKEN' });
    }
    if (isDbDown(err)) {
      if (officialId) {
        return res.status(503).json({ success: false, error: 'Official verification is unavailable right now. Try again shortly or register as a citizen.', code: 'AUTH_SERVICE_UNAVAILABLE' });
      }
      // Offline mode: a guest citizen session carried entirely in the token (never an elevated role)
      logger.warn(`[Auth] DB offline — issuing guest citizen session for ${mail}`);
      const guest = { id: `guest-${crypto.randomUUID()}`, name, email: mail, city: city || null, role: 'citizen', isGuest: true };
      return sendSession(res, guest, 201, 'Account created in offline mode — it will not persist after the session ends');
    }
    logger.error('Register error:', err);
    return res.status(500).json({ success: false, error: 'Registration failed', code: 'REGISTER_ERROR' });
  }
});

/**
 * POST /api/v1/auth/login
 * Body: { email, password }
 */
router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body || {});
  if (!parsed.success) return validationError(res, parsed.error);
  const { email: mail, password } = parsed.data;

  const key = failKey(req, mail);
  if (isLocked(key)) {
    return res.status(429).json({ success: false, error: 'Too many failed attempts. Try again in 15 minutes.', code: 'TOO_MANY_ATTEMPTS' });
  }
  const invalid = () => {
    recordFailure(key);
    return res.status(401).json({ success: false, error: 'Incorrect email or password', code: 'INVALID_CREDENTIALS' });
  };

  const demoUser = getDemoUserByEmail(mail);
  if (demoUser) {
    if (!checkDemoPassword(password)) return invalid();
    failures.delete(key);
    logger.info(`[Auth] Demo login: ${mail} (${demoUser.role})`);
    return sendSession(res, demoUser);
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: mail } });
    // Compare against a dummy hash when the user does not exist to keep timing uniform
    const ok = await bcrypt.compare(password, user?.passwordHash || '$2a$12$C6UzMDM.H6dfI/f/IKcEeO5a8o0JgD8QJ5Gv4m0bVfS1o1yH0lK2u');
    if (!user || !ok) return invalid();
    failures.delete(key);
    logger.info(`[Auth] Login: ${mail}`);
    return sendSession(res, user);
  } catch (err) {
    if (isDbDown(err)) {
      return res.status(503).json({
        success: false,
        error: 'Account service is temporarily unavailable. Demo accounts still work.',
        code: 'AUTH_SERVICE_UNAVAILABLE',
      });
    }
    logger.error('Login error:', err);
    return res.status(500).json({ success: false, error: 'Login failed', code: 'LOGIN_ERROR' });
  }
});

/**
 * POST /api/v1/auth/refresh — rotates the refresh cookie and returns a new access token + user.
 */
router.post('/refresh', async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) {
    return res.status(401).json({ success: false, error: 'No active session', code: 'NO_REFRESH_TOKEN' });
  }
  let decoded;
  try {
    decoded = verifyRefresh(token);
  } catch (_) {
    clearRefreshCookie(res);
    return res.status(401).json({ success: false, error: 'Session expired', code: 'INVALID_REFRESH_TOKEN' });
  }
  const { user, error } = await resolveUser(decoded);
  if (error) {
    if (error.status === 401) clearRefreshCookie(res);
    return res.status(error.status).json({ success: false, error: error.message, code: error.code });
  }
  const { accessToken, refreshToken } = issueTokens(user);
  setRefreshCookie(res, refreshToken);
  return res.json({ success: true, data: { accessToken, user }, message: 'Token refreshed' });
});

/**
 * POST /api/v1/auth/logout — clears the refresh cookie.
 */
router.post('/logout', (_req, res) => {
  clearRefreshCookie(res);
  res.json({ success: true, data: null, message: 'Logged out' });
});

/**
 * GET /api/v1/auth/me — current user.
 */
router.get('/me', authenticate, (req, res) => {
  const { passwordHash: _ph, ...safeUser } = req.user;
  res.json({ success: true, data: { user: safeUser }, message: 'User profile retrieved' });
});

/**
 * PUT /api/v1/auth/me — update name / phone / city / SMS preference.
 */
router.put('/me', authenticate, async (req, res) => {
  const schema = z.object({
    phone: z.string().trim().max(20).optional(),
    city: z.string().trim().max(100).optional(),
    smsAlertsEnabled: z.boolean().optional(),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return validationError(res, parsed.error);

  if (req.user.isDemo || req.user.isGuest) {
    // Demo and offline accounts are not stored — echo the change for this session only
    return res.json({ success: true, data: { user: { ...req.user, ...parsed.data } }, message: 'Profile updated for this session' });
  }
  try {
    const user = await prisma.user.update({ where: { id: req.user.id }, data: parsed.data, select: SAFE_USER_FIELDS });
    res.json({ success: true, data: { user }, message: 'Profile updated' });
  } catch (err) {
    logger.error('Profile update error:', err);
    res.status(isDbDown(err) ? 503 : 500).json({ success: false, error: 'Could not save your profile', code: 'UPDATE_ERROR' });
  }
});

const createMailTransport = async () => {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  
  logger.info('[Auth] SMTP env credentials missing, using Ethereal email fallback');
  const testAccount = await nodemailer.createTestAccount();
  return nodemailer.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
};

/**
 * POST /api/v1/auth/forgot-password
 * Input: { email }
 * Output: { success, message, previewUrl? }
 */
router.post('/forgot-password', async (req, res) => {
  try {
    const parsedEmail = email.safeParse(req.body?.email);
    if (!parsedEmail.success) return validationError(res, parsedEmail.error);
    const mail = parsedEmail.data;
    if (getDemoUserByEmail(mail)) {
      return res.status(400).json({ success: false, error: 'Demo accounts use the shared demo password (demo1234).', code: 'DEMO_ACCOUNT' });
    }

    const user = await prisma.user.findUnique({ where: { email: mail } });
    if (!user) {
      // Return success to prevent email enumeration
      return res.json({ success: true, message: 'If this email exists, a password reset link has been sent.' });
    }

    // Generate token
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 3600 * 1000); // 1 hour expiration

    // Delete existing tokens for this email and create new one
    await prisma.passwordResetToken.deleteMany({ where: { email: mail } });
    await prisma.passwordResetToken.create({
      data: {
        email: mail,
        token,
        expiresAt,
      },
    });

    // The link must point at the web app, not at this API host
    const clientUrl = process.env.CLIENT_URL || req.get('origin') || 'http://localhost:5173';
    const resetLink = `${clientUrl}/reset-password?token=${token}`;

    const transporter = await createMailTransport();
    const mailOptions = {
      from: '"CivicaX Support" <noreply@civicax.org>',
      to: mail,
      subject: 'CivicaX Password Reset Request',
      text: `You requested a password reset. Please click on the link to reset your password: ${resetLink}`,
      html: `
        <div style="font-family: sans-serif; padding: 20px; color: #333;">
          <h2>CivicaX Password Reset</h2>
          <p>You requested a password reset for your CivicaX account.</p>
          <p>Please click the button below to reset your password. This link is valid for 1 hour.</p>
          <div style="margin: 24px 0;">
            <a href="${resetLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Reset Password</a>
          </div>
          <p style="font-size: 12px; color: #666;">If you didn't request this, you can safely ignore this email.</p>
        </div>
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    let previewUrl = null;
    if (transporter.options.host === 'smtp.ethereal.email') {
      previewUrl = nodemailer.getTestMessageUrl(info);
      logger.info(`[Auth] Ethereal reset email preview: ${previewUrl}`);
    }

    res.json({
      success: true,
      message: 'If this email exists, a password reset link has been sent.',
      previewUrl: process.env.NODE_ENV === 'production' ? null : previewUrl,
    });
  } catch (err) {
    if (isDbDown(err)) {
      return res.status(503).json({ success: false, error: 'Password reset is temporarily unavailable', code: 'AUTH_SERVICE_UNAVAILABLE' });
    }
    logger.error('Forgot password error:', err);
    res.status(500).json({ success: false, error: 'Failed to process forgot password request', code: 'FORGOT_PASSWORD_ERROR' });
  }
});

/**
 * POST /api/v1/auth/reset-password
 * Input: { token, password }
 * Output: { success, message }
 */
router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ success: false, error: 'Token and password are required', code: 'BAD_REQUEST' });
    }

    const pw = registerSchema.shape.password.safeParse(password);
    if (!pw.success) return validationError(res, pw.error);

    const resetToken = await prisma.passwordResetToken.findUnique({ where: { token } });
    if (!resetToken || resetToken.expiresAt < new Date()) {
      return res.status(400).json({ success: false, error: 'Invalid or expired reset token', code: 'INVALID_TOKEN' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    
    // Perform update and token deletion in a transaction
    await prisma.$transaction([
      prisma.user.update({
        where: { email: resetToken.email },
        data: { passwordHash },
      }),
      prisma.passwordResetToken.delete({
        where: { token },
      }),
    ]);

    logger.info(`[Auth] Password successfully reset for user: ${resetToken.email}`);
    res.json({ success: true, message: 'Password has been reset successfully' });
  } catch (err) {
    if (isDbDown(err)) {
      return res.status(503).json({ success: false, error: 'Password reset is temporarily unavailable', code: 'AUTH_SERVICE_UNAVAILABLE' });
    }
    logger.error('Reset password error:', err);
    res.status(500).json({ success: false, error: 'Failed to reset password', code: 'RESET_PASSWORD_ERROR' });
  }
});

const DEMO_LOCKED = 'Demo accounts are shared, so their password cannot be changed and they cannot be deleted. Create your own account to try this.';

/**
 * PUT /api/v1/auth/change-password
 * Body: { currentPassword, newPassword }
 */
router.put('/change-password', authenticate, async (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: registerSchema.shape.password,
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return validationError(res, parsed.error);
  if (req.user.isDemo || req.user.isGuest) return res.status(403).json({ success: false, error: DEMO_LOCKED, code: 'DEMO_ACCOUNT' });
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { passwordHash: true } });
    if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
      return res.status(400).json({ success: false, error: 'Your current password is incorrect', field: 'currentPassword', code: 'WRONG_PASSWORD' });
    }
    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return res.status(400).json({ success: false, error: 'Choose a password you have not used here', field: 'newPassword', code: 'SAME_PASSWORD' });
    }
    await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) } });
    logger.info(`[Auth] Password changed for ${req.user.email}`);
    res.json({ success: true, message: 'Password updated' });
  } catch (err) {
    logger.error('Change password error:', err);
    res.status(isDbDown(err) ? 503 : 500).json({ success: false, error: 'Could not change your password', code: 'CHANGE_PASSWORD_ERROR' });
  }
});

/**
 * DELETE /api/v1/auth/account
 * Removes the account's personal data. Reports already filed stay on the public record, unattributed.
 */
router.delete('/account', authenticate, async (req, res) => {
  if (req.user.isDemo || req.user.isGuest) return res.status(403).json({ success: false, error: DEMO_LOCKED, code: 'DEMO_ACCOUNT' });
  const id = req.user.id;
  try {
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: id } }),
      prisma.civicReportUpvote.deleteMany({ where: { userId: id } }),
      prisma.volunteer.deleteMany({ where: { userId: id } }),
      prisma.user.update({
        where: { id },
        data: {
          name: 'Deleted user',
          email: `deleted-${id}@deleted.civicax`,
          phone: null,
          city: null,
          smsAlertsEnabled: false,
          passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
        },
      }),
    ]);
    clearRefreshCookie(res);
    logger.info(`[Auth] Account ${id} deleted`);
    res.json({ success: true, message: 'Your account has been deleted' });
  } catch (err) {
    logger.error('Delete account error:', err);
    res.status(isDbDown(err) ? 503 : 500).json({ success: false, error: 'Could not delete your account', code: 'DELETE_ACCOUNT_ERROR' });
  }
});

module.exports = router;
