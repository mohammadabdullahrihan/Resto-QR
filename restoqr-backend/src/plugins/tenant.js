import mongoose from 'mongoose';
import { getTenantId, isUnscoped } from '../utils/tenantContext.js';

const QUERY_OPS = [
  'find',
  'findOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'updateOne',
  'updateMany',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'countDocuments',
  'distinct',
];

export class TenantContextError extends Error {
  constructor(modelName, op) {
    super(`Tenant context missing for ${modelName}.${op}. Wrap the call in runWithTenant() or runUnscoped().`);
    this.name = 'TenantContextError';
  }
}

// Resolve the tenant for an operation: explicit option > async context.
// Returns a restaurantId string, or null when the operation is explicitly unscoped.
// Throws if there is no context at all (fail closed rather than leak across tenants).
function resolveTenant(options, modelName, op) {
  if (options?.unscoped === true || isUnscoped()) return null;
  const id = getTenantId();
  if (!id) throw new TenantContextError(modelName, op);
  return id;
}

/**
 * Auto-injects restaurantId into every find/update/delete/count/aggregate and stamps it on
 * every save/insert, for any schema that declares a `restaurantId` path.
 * Schemas without that path (e.g. restaurants, refresh tokens) are untouched.
 */
export function tenantPlugin(schema) {
  if (!schema.path('restaurantId')) return;

  schema.pre(QUERY_OPS, function () {
    const tenantId = resolveTenant(this.getOptions(), this.model.modelName, this.op);
    if (tenantId) this.where({ restaurantId: tenantId });
  });

  schema.pre('aggregate', function () {
    const tenantId = resolveTenant(this.options, this.model().modelName, 'aggregate');
    if (tenantId) this.pipeline().unshift({ $match: { restaurantId: new mongoose.Types.ObjectId(tenantId) } });
  });

  // Stamp BEFORE validation, so a schema with `restaurantId: { required: true }` accepts documents
  // created without it inside a tenant context. 'save' is kept as well for `validateBeforeSave: false`.
  const stamp = function (op) {
    const tenantId = resolveTenant({}, this.constructor.modelName, op);
    if (!tenantId) return;
    if (this.restaurantId && String(this.restaurantId) !== tenantId) {
      throw new Error('restaurantId does not match the current tenant');
    }
    this.restaurantId = tenantId;
  };
  schema.pre('validate', function () {
    stamp.call(this, 'save');
  });
  schema.pre('save', function () {
    stamp.call(this, 'save');
  });

  schema.pre('insertMany', function (docs) {
    const tenantId = resolveTenant({}, this.modelName, 'insertMany');
    if (!tenantId) return;
    for (const d of docs) {
      if (d.restaurantId && String(d.restaurantId) !== tenantId) {
        throw new Error('restaurantId does not match the current tenant');
      }
      d.restaurantId = tenantId;
    }
  });
}
