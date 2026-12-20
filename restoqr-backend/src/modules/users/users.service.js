import bcrypt from 'bcryptjs';
import mongoose from '../../config/mongoose.js';
import { User } from '../../models/User.js';
import { AuditLog } from '../../models/AuditLog.js';
import { ApprovalAttempt } from '../../models/ApprovalAttempt.js';
import { PIN_LOGIN_ROLES, APPROVER_ROLES } from '../../models/enums.js';
import { hashSecret } from '../auth/auth.service.js';
import { generateTemporaryPassword } from '../super/super.service.js';
import { revokeAllForUser } from '../auth/tokens.js';
import { invalidateUser } from '../../utils/accountGuard.js';
import { dropUser } from '../../sockets/emit.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';

// Staff sign in either with email + password (owner/manager/cashier) or a PIN (waiter/kitchen).
const group = (role) => (PIN_LOGIN_ROLES.includes(role) ? 'pin' : 'email');
const invalid = (path, message) => badRequest('Validation failed', 'VALIDATION_ERROR', [{ path, message }]);

async function pinInUse(pinValue, exceptUserId) {
  const holders = await User.find({ isActive: true, pinHash: { $exists: true, $ne: null }, ...(exceptUserId && { _id: { $ne: exceptUserId } }) }).select('+pinHash');
  for (const h of holders) if (await bcrypt.compare(pinValue, h.pinHash)) return true;
  return false;
}

const record = (req, action, user, before, after) =>
  AuditLog.create({
    restaurantId: req.user.restaurantId,
    actorId: req.user.id,
    action,
    entity: 'user',
    entityId: user._id,
    before,
    after,
    ip: req.ip,
  });

const activeOwnersExcept = (id) => User.countDocuments({ role: 'owner', isActive: true, _id: { $ne: id } });

export async function listUsers({ limit, cursor, role, active }) {
  const filter = {
    role: { $ne: 'superadmin' },
    ...(role && { role }),
    ...(active && { isActive: active === 'true' }),
    ...(cursor && { _id: { $lt: cursor } }),
  };
  const rows = await User.find(filter).select('+pinHash').sort({ _id: -1 }).limit(limit + 1);
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? String(items[items.length - 1]._id) : null };
}

export async function getUser(id) {
  const user = await User.findById(id).select('+pinHash');
  if (!user) throw notFound();
  return user;
}

/**
 * Email roles (owner/manager/cashier) get a one-time temporary password and must change it at first
 * login. waiter/kitchen sign in with a PIN. An owner/manager may also be given a refund-approval PIN.
 */
// The refund-approval PIN releases money, so a NEW one must be 6 digits (a 4-digit PIN falls to a patient guesser in days;
// docs/06_Plan.md D31). PINs that already exist, including 4-digit ones, keep working. Waiter/kitchen login PINs stay 4 to 6.
const assertApprovalPin = (role, pinValue) => {
  if (pinValue && APPROVER_ROLES.includes(role) && !/^\d{6}$/.test(pinValue)) throw invalid('pin', 'an approval PIN must be exactly 6 digits');
};

export async function createUser(req, input) {
  const group_ = group(input.role);
  if (group_ === 'pin') {
    if (!input.pin) throw invalid('pin', 'required for this role');
    if (input.email) throw invalid('email', 'PIN-only staff have no email');
  } else {
    if (!input.email) throw invalid('email', 'required for this role');
    if (input.pin && !APPROVER_ROLES.includes(input.role)) throw invalid('pin', 'only owner/manager may have an approval PIN');
  }
  assertApprovalPin(input.role, input.pin);
  if (input.email && (await User.exists({ email: input.email }))) throw conflict('This email is already registered', 'DUPLICATE');
  if (input.pin && (await pinInUse(input.pin))) throw conflict('This PIN is already used by another staff member', 'PIN_IN_USE');

  const temporaryPassword = group_ === 'email' ? generateTemporaryPassword() : undefined;
  const user = await User.create({
    name: input.name,
    role: input.role,
    email: input.email,
    ...(temporaryPassword && { passwordHash: await hashSecret(temporaryPassword), mustChangePassword: true }),
    ...(input.pin && { pinHash: await hashSecret(input.pin) }),
  });
  await record(req, 'user.create', user, undefined, { name: user.name, role: user.role, email: user.email ?? null });
  return { user: await User.findById(user._id).select('+pinHash'), temporaryPassword };
}

export async function updateUser(req, id, input) {
  const user = await getUser(id);
  const before = { name: user.name, email: user.email ?? null, role: user.role };

  if (input.role && input.role !== user.role) {
    // The owner account is never re-roled here, and nobody becomes owner through this endpoint
    // (the schema only admits the four staff roles).
    if (user.role === 'owner') throw invalid('role', 'the owner role cannot be changed');
    // Email staff (cashier/manager) and PIN staff (waiter/kitchen) sign in differently: no hop between them.
    if (group(input.role) !== group(user.role)) {
      throw invalid('role', 'cannot switch between email and PIN staff; create a new account instead');
    }
    user.role = input.role;
    // An approval PIN only makes sense for owner/manager (waiter/kitchen keep their login PIN).
    if (!APPROVER_ROLES.includes(user.role) && !PIN_LOGIN_ROLES.includes(user.role)) user.pinHash = undefined;
  }
  if (input.name) user.name = input.name;
  if (input.email) {
    if (group(user.role) === 'pin') throw invalid('email', 'PIN-only staff have no email');
    if (input.email !== user.email && (await User.exists({ email: input.email, _id: { $ne: user._id } }))) {
      throw conflict('This email is already registered', 'DUPLICATE');
    }
    user.email = input.email;
  }
  await user.save();
  // A new role or a new email address both end the person's sessions (a changed address must not leave the old login alive).
  if (user.role !== before.role || (before.email && user.email !== before.email)) {
    await revokeAllForUser(user._id); // new role => sign in again
    invalidateUser(user._id);
    dropUser(user._id);
  }
  await record(req, 'user.update', user, before, { name: user.name, email: user.email ?? null, role: user.role });
  return getUser(user._id);
}

export async function resetPin(req, id, pinValue) {
  const user = await getUser(id);
  if (!PIN_LOGIN_ROLES.includes(user.role) && !APPROVER_ROLES.includes(user.role)) {
    throw invalid('role', 'this role does not use a PIN');
  }
  assertApprovalPin(user.role, pinValue);
  if (await pinInUse(pinValue, user._id)) throw conflict('This PIN is already used by another staff member', 'PIN_IN_USE');
  user.pinHash = await hashSecret(pinValue);
  await user.save();
  // A new PIN also clears every wrong-PIN strike/lock held against this approver, including the per-approver brake.
  await ApprovalAttempt.deleteMany({ approverId: user._id });
  await revokeAllForUser(user._id);
  invalidateUser(user._id);
  dropUser(user._id);
  await record(req, 'user.pin_reset', user);
  return getUser(user._id);
}

export async function setActive(req, id, active) {
  const user = await getUser(id);
  if (user.isActive === active) return user;
  if (!active && user.role === 'owner' && (await activeOwnersExcept(user._id)) === 0) {
    throw conflict('A restaurant must keep at least one owner', 'LAST_OWNER');
  }
  await mongoose.connection.transaction(async (session) => {
    user.isActive = active;
    await user.save({ session });
    if (!active) await revokeAllForUser(user._id);
  });
  invalidateUser(user._id);
  if (!active) dropUser(user._id);
  await record(req, active ? 'user.update' : 'user.deactivate', user, { isActive: !active }, { isActive: active });
  return getUser(user._id);
}
