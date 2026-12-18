import mongoose from '../config/mongoose.js';
import { AUDIT_ACTIONS } from './enums.js';

// Append-only. Refunds, menu price changes and staff changes are all recorded here.
const auditLogSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', default: null },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    entity: String,
    entityId: mongoose.Schema.Types.ObjectId,
    before: mongoose.Schema.Types.Mixed,
    after: mongoose.Schema.Types.Mixed,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ restaurantId: 1, createdAt: -1 });

const IMMUTABLE_MSG = 'Audit logs are append-only';
const blocked = () => {
  throw new Error(IMMUTABLE_MSG);
};
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  auditLogSchema.pre(op, blocked);
}
auditLogSchema.pre('save', function () {
  if (!this.isNew) throw new Error(IMMUTABLE_MSG);
});

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);

export async function audit(req, { action, entity, entityId, before, after }) {
  return AuditLog.create({
    restaurantId: req.user?.restaurantId ?? null,
    actorId: req.user?.id,
    action,
    entity,
    entityId,
    before,
    after,
    ip: req.ip,
  });
}
