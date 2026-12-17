/**
 * WebSocket event handlers for CivicaX real-time features.
 * Namespace: / (root, using Socket.io rooms)
 *
 * Events emitted by server:
 * - alert:new — new emergency alert created
 * - alert:updated — emergency alert updated
 * - zone:status-change — zone or safe zone status changed
 * - safety:urgent — immediate-urgency safety report submitted
 * - notification:new — new notification for a specific user
 *
 * @param {import('socket.io').Server} io
 */
const logger = require('../config/logger');

const { verifyAccess } = require('../config/authTokens');
const { resolveUser } = require('../middleware/auth');

const STAFF_ROLES = ['responder', 'department_op', 'government', 'admin'];
const COMMAND_ROLES = ['government', 'admin'];

/**
 * Sockets authenticate with the same access token as the REST API (handshake `auth.token`).
 * Anonymous sockets still get public broadcasts (flood risk, alerts); personal and staff
 * rooms are joined by the server from the verified token, never from client input.
 */
const authenticateSocket = async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next();
  try {
    const { user } = await resolveUser(verifyAccess(token));
    if (user) socket.data.user = { id: user.id, role: user.role, name: user.name };
  } catch (_) { /* invalid or expired token: treat as anonymous */ }
  return next();
};

const joinRooms = (socket) => {
  const u = socket.data.user;
  if (!u) return;
  socket.join(`user:${u.id}`);
  socket.join(`role:${u.role}`);
  if (STAFF_ROLES.includes(u.role)) socket.join('staff');
  if (COMMAND_ROLES.includes(u.role)) socket.join('government');
};

const setupSocketHandlers = (io) => {
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    joinRooms(socket);
    logger.info(`WebSocket client connected: ${socket.id}${socket.data.user ? ` (${socket.data.user.role})` : ' (anonymous)'}`);

    // Kept for older clients: rooms now come from the verified token, so these only re-join them.
    socket.on('join:user', () => joinRooms(socket));
    socket.on('join:government', () => joinRooms(socket));

    socket.on('camp:activate', (data) => {
      if (!COMMAND_ROLES.includes(socket.data.user?.role)) return;
      io.emit('camp:activated', data);
      logger.info('WebSocket broadcast camp:activated', data);
    });

    socket.on('disconnect', () => {
      logger.info(`WebSocket client disconnected: ${socket.id}`);
    });

    socket.on('error', (err) => {
      logger.error(`WebSocket error on ${socket.id}:`, err);
    });
  });

  logger.info('WebSocket handlers initialized (token-authenticated rooms)');
};

/**
 * Emits a notification to a specific user's room.
 * @param {import('socket.io').Server} io
 * @param {string} userId
 * @param {Object} notification
 */
const emitUserNotification = (io, userId, notification) => {
  io.to(`user:${userId}`).emit('notification:new', notification);
};

/**
 * Store a notification for a user and push it live to their sockets.
 * Never throws: a failed notification must not break the request that caused it.
 */
const notifyUser = async (io, prisma, userId, { type, title, body }) => {
  if (!userId) return null;
  try {
    const n = await prisma.notification.create({ data: { userId, type, title, body } });
    if (io) emitUserNotification(io, userId, n);
    return n;
  } catch (err) {
    logger.warn(`[Notify] Could not notify ${userId}: ${err.message}`);
    return null;
  }
};

/** Notify every user with one of the given roles. */
const notifyRoles = async (io, prisma, roles, payload) => {
  try {
    const users = await prisma.user.findMany({ where: { role: { in: roles } }, select: { id: true } });
    await Promise.all(users.map((u) => notifyUser(io, prisma, u.id, payload)));
  } catch (err) {
    logger.warn(`[Notify] Role notification failed: ${err.message}`);
  }
};

module.exports = { setupSocketHandlers, emitUserNotification, notifyUser, notifyRoles };
