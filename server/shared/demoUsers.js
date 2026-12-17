/**
 * Demo accounts — one per portal role, usable with or without a database.
 *
 * They still require the shared demo password (DEMO_PASSWORD, default "demo1234").
 * Set DEMO_ACCOUNTS=false in production to disable them entirely.
 */
const crypto = require('crypto');

const DEMO_USERS = [
  {
    id: 'demo-citizen-id-001',
    name: 'Priya Rawat',
    email: 'citizen@civicax.demo',
    role: 'citizen',
    city: 'Kedarnath',
    phone: '+919876543210',
    smsAlertsEnabled: true,
  },
  {
    id: 'demo-responder-id-005',
    name: 'Inspector Negi (SDRF)',
    email: 'responder@civicax.demo',
    role: 'responder',
    city: 'Gaurikund',
    phone: '+919876543214',
    smsAlertsEnabled: true,
  },
  {
    id: 'demo-dept-id-002',
    name: 'Ramesh Bisht (PWD)',
    email: 'dept@civicax.demo',
    role: 'department_op',
    city: 'Rudraprayag',
    phone: '+919876543211',
    smsAlertsEnabled: true,
  },
  {
    id: 'demo-gov-id-003',
    name: 'Collector Singh',
    email: 'gov@civicax.demo',
    role: 'government',
    city: 'Rudraprayag',
    phone: '+919876543212',
    smsAlertsEnabled: true,
  },
  {
    id: 'demo-admin-id-004',
    name: 'Admin CivicaX',
    email: 'admin@civicax.demo',
    role: 'admin',
    city: 'Dehradun',
    phone: '+919876543213',
    smsAlertsEnabled: true,
  },
].map((u) => ({ ...u, isDemo: true, createdAt: '2026-01-01T00:00:00.000Z' }));

const DEMO_USERS_BY_EMAIL = Object.fromEntries(DEMO_USERS.map((u) => [u.email, u]));
const DEMO_USERS_BY_ID = Object.fromEntries(DEMO_USERS.map((u) => [u.id, u]));

const demoAccountsEnabled = () => String(process.env.DEMO_ACCOUNTS ?? 'true').toLowerCase() !== 'false';
const demoPassword = () => process.env.DEMO_PASSWORD || 'demo1234';

function getDemoUserByEmail(email) {
  if (!email || !demoAccountsEnabled()) return null;
  return DEMO_USERS_BY_EMAIL[String(email).toLowerCase().trim()] || null;
}

function getDemoUserById(id) {
  if (!id || !demoAccountsEnabled()) return null;
  return DEMO_USERS_BY_ID[id] || null;
}

/** Constant-time comparison against the demo password. */
function checkDemoPassword(password) {
  const a = crypto.createHash('sha256').update(String(password ?? '')).digest();
  const b = crypto.createHash('sha256').update(demoPassword()).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  DEMO_USERS,
  DEMO_USERS_BY_EMAIL,
  DEMO_USERS_BY_ID,
  getDemoUserByEmail,
  getDemoUserById,
  checkDemoPassword,
  demoAccountsEnabled,
};
