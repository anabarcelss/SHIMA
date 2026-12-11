const crypto = require('node:crypto');
const dataSource = require('../models');

function computeDispatchSignature(orderId, channel, eventType) {
  return crypto
    .createHash('sha256')
    .update(`${Number(orderId)}:${String(channel)}:${String(eventType)}`)
    .digest('hex');
}

async function acquireDispatchLock(
  orderId,
  channel,
  eventType,
  { manual = false, staleMs = 120000, db = dataSource } = {}
) {
  const numericOrderId = Number(orderId);
  if (!Number.isInteger(numericOrderId) || numericOrderId < 1 || !db || !db.Order_dispatch_lock) {
    return { acquired: true, skippedLockTable: true };
  }

  const signatureHash = computeDispatchSignature(numericOrderId, channel, eventType);
  const now = new Date();

  try {
    const created = await db.Order_dispatch_lock.create({
      order_id: numericOrderId,
      channel,
      event_type: String(eventType),
      signature_hash: signatureHash,
      status: 'in_progress',
      attempts: 1,
      last_error: null,
      sent_at: null,
      locked_at: now,
    });
    return { acquired: true, lock: created, signatureHash };
  } catch (err) {
    if (err && err.original && err.original.errno === 1213) {
      return { acquired: false, reason: 'in_progress', signatureHash };
    }
    if (!err || err.name !== 'SequelizeUniqueConstraintError') {
      throw err;
    }
  }

  try {
    return await db.sequelize.transaction(async (transaction) => {
      const existing = await db.Order_dispatch_lock.findOne({
        where: { signature_hash: signatureHash },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });

      if (!existing) {
        return { acquired: false, reason: 'in_progress', signatureHash };
      }

      const blockInProgress = !manual || channel === 'whatsapp';
      if (blockInProgress && existing.status === 'in_progress') {
        const lockedAtMs = existing.locked_at ? new Date(existing.locked_at).getTime() : 0;
        if (lockedAtMs > 0 && now.getTime() - lockedAtMs < staleMs) {
          return { acquired: false, reason: 'in_progress', lock: existing, signatureHash };
        }
      } else if (existing.status === 'sent' && !manual) {
        return { acquired: false, reason: 'already_sent', lock: existing, signatureHash };
      }

      await existing.update(
        {
          status: 'in_progress',
          attempts: Number(existing.attempts || 0) + 1,
          last_error: null,
          locked_at: now,
        },
        { transaction }
      );
      return { acquired: true, lock: existing, isRetry: true, signatureHash };
    });
  } catch (err) {
    if (
      err &&
      (err.name === 'SequelizeUniqueConstraintError' ||
        (err.original && err.original.errno === 1213))
    ) {
      return { acquired: false, reason: 'in_progress', signatureHash };
    }
    throw err;
  }
}

async function markDispatchLockSent(orderId, channel, eventType, { db = dataSource } = {}) {
  const numericOrderId = Number(orderId);
  if (!Number.isInteger(numericOrderId) || numericOrderId < 1 || !db || !db.Order_dispatch_lock) {
    return false;
  }
  const signatureHash = computeDispatchSignature(numericOrderId, channel, eventType);
  const now = new Date();
  const [updatedCount] = await db.Order_dispatch_lock.update(
    { status: 'sent', sent_at: now, last_error: null },
    { where: { signature_hash: signatureHash } }
  );
  if (updatedCount === 0) {
    try {
      await db.Order_dispatch_lock.create({
        order_id: numericOrderId,
        channel,
        event_type: String(eventType),
        signature_hash: signatureHash,
        status: 'sent',
        attempts: 1,
        last_error: null,
        sent_at: now,
        locked_at: now,
      });
    } catch (_err) {
      await db.Order_dispatch_lock.update(
        { status: 'sent', sent_at: now, last_error: null },
        { where: { signature_hash: signatureHash } }
      ).catch(() => {});
    }
  }
  return true;
}

async function markDispatchLockFailed(orderId, channel, eventType, errorMessage, { db = dataSource } = {}) {
  const numericOrderId = Number(orderId);
  if (!Number.isInteger(numericOrderId) || numericOrderId < 1 || !db || !db.Order_dispatch_lock) {
    return false;
  }
  const signatureHash = computeDispatchSignature(numericOrderId, channel, eventType);
  const safeErr = String(errorMessage || 'Falha no disparo').slice(0, 255);
  const [updatedCount] = await db.Order_dispatch_lock.update(
    { status: 'failed', last_error: safeErr },
    { where: { signature_hash: signatureHash } }
  );
  if (updatedCount === 0) {
    try {
      await db.Order_dispatch_lock.create({
        order_id: numericOrderId,
        channel,
        event_type: String(eventType),
        signature_hash: signatureHash,
        status: 'failed',
        attempts: 1,
        last_error: safeErr,
        sent_at: null,
        locked_at: new Date(),
      });
    } catch (_err) {
      await db.Order_dispatch_lock.update(
        { status: 'failed', last_error: safeErr },
        { where: { signature_hash: signatureHash } }
      ).catch(() => {});
    }
  }
  return true;
}

async function getLockedPrintTicketTypes(orderId, { db = dataSource } = {}) {
  const numericOrderId = Number(orderId);
  if (!Number.isInteger(numericOrderId) || numericOrderId < 1 || !db || !db.Order_dispatch_lock) {
    return new Set();
  }
  const rows = await db.Order_dispatch_lock.findAll({
    where: {
      order_id: numericOrderId,
      channel: 'print',
    },
    attributes: ['event_type', 'status'],
  });
  const locked = new Set();
  for (const row of rows) {
    if (row.status === 'sent' || row.status === 'in_progress') {
      locked.add(String(row.event_type));
    }
  }
  return locked;
}

async function hasActiveOrSentDispatchLock(
  orderId,
  channel,
  eventType,
  { staleMs = 120000, db = dataSource } = {}
) {
  const numericOrderId = Number(orderId);
  if (!Number.isInteger(numericOrderId) || numericOrderId < 1 || !db || !db.Order_dispatch_lock) {
    return { exists: false, reason: null };
  }
  const existing = await db.Order_dispatch_lock.findOne({
    where: {
      order_id: numericOrderId,
      channel,
      event_type: String(eventType),
    },
    attributes: ['status', 'locked_at', 'sent_at'],
  });
  if (!existing) {
    return { exists: false, reason: null };
  }
  if (existing.status === 'sent') {
    return { exists: true, reason: 'already_sent' };
  }
  if (existing.status === 'in_progress') {
    const lockedAtMs = existing.locked_at ? new Date(existing.locked_at).getTime() : 0;
    if (lockedAtMs > 0 && Date.now() - lockedAtMs < staleMs) {
      return { exists: true, reason: 'in_progress' };
    }
  }
  return { exists: false, reason: null };
}

module.exports = {
  computeDispatchSignature,
  acquireDispatchLock,
  markDispatchLockSent,
  markDispatchLockFailed,
  getLockedPrintTicketTypes,
  hasActiveOrSentDispatchLock,
};
