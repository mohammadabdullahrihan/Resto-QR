// Single source of truth for every closed value set (docs/05_Schema.md).
// Imported by Mongoose models AND Zod schemas on the backend.
//
// !! The frontend keeps a byte-identical copy at restoqr-frontend/src/lib/enums.js (the two apps
// !! deploy from separate root directories, so they cannot share a file). A frontend test fails if
// !! the two copies drift. Change both files together. Keep this file free of imports.

const list = (...values) => Object.freeze(values);

// ---- identity -------------------------------------------------------------------------------
export const ROLES = list('superadmin', 'owner', 'manager', 'cashier', 'waiter', 'kitchen');
// Roles that may sign in with restaurant code + PIN on a shared tablet.
export const PIN_LOGIN_ROLES = list('waiter', 'kitchen');
// Roles whose PIN is only an approval PIN (refunds); they can never PIN-log-in.
export const APPROVER_ROLES = list('owner', 'manager');

// ---- restaurant / subscription --------------------------------------------------------------
export const PLANS = list('free', 'qr_basic', 'qr_kitchen');
export const CREATED_VIA = list('admin', 'self');
export const SUBSCRIPTION_STATUSES = list('active', 'past_due', 'suspended');

// ---- orders ---------------------------------------------------------------------------------
export const ORDER_STATUSES = list('placed', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'rejected', 'cancelled');
export const ORDER_SOURCES = list('qr', 'waiter', 'marketplace');
export const ORDER_ITEM_STATUSES = list('pending', 'preparing', 'ready');
export const REJECTION_REASONS = list('out_of_stock', 'wrong_table', 'duplicate', 'kitchen_closed', 'other');
// Why a manager/owner cancelled an already-confirmed order (required, audited).
export const CANCEL_REASONS = list('customer_request', 'kitchen_issue', 'out_of_stock', 'duplicate', 'other');

// ---- table sessions & calls -----------------------------------------------------------------
export const SESSION_STATUSES = list('open', 'billing', 'closed');
// A table is a dining table, or the one hidden "table" that stands for the restaurant's takeaway link (D98).
export const TABLE_KINDS = list('dine', 'takeaway');
// The takeaway link's one fixed name (a one-item list only so the enum checks cover it): every screen can show it as itself and not as "টেবিল ...".
export const TAKEAWAY_LABELS = list('টেকঅ্যাওয়ে');
export const CALL_TYPES = list('waiter', 'bill');
export const CALL_STATUSES = list('open', 'handled');

// ---- money ----------------------------------------------------------------------------------
export const PAYMENT_METHODS = list('cash', 'bkash', 'nagad', 'card');
export const REFUND_REASONS = list('wrong_item', 'quality_issue', 'long_wait', 'duplicate_charge', 'customer_cancelled', 'other');
export const REFUND_STATUSES = list('requested', 'approved', 'denied');

// ---- audit ----------------------------------------------------------------------------------
export const AUDIT_ACTIONS = list(
  'restaurant.create',
  'restaurant.suspend',
  'restaurant.unsuspend',
  'restaurant.update',
  'restaurant.delete',
  'user.create',
  'user.update',
  'user.deactivate',
  'user.pin_reset',
  'menu.item.create',
  'menu.item.update',
  'menu.item.delete',
  'menu.item.price_change',
  'menu.category.create',
  'menu.category.update',
  'menu.category.delete',
  'table.create',
  'table.update',
  'table.qr_rotate',
  'order.edit',
  'order.reject',
  'order.cancel',
  'session.close_unpaid',
  'payment.create',
  'refund.request',
  'refund.approve',
  'refund.deny',
  'settings.update',
  'auth.pin_locked',
  'auth.password_change',
  'auth.2fa_enable',
  'auth.2fa_recovery_used',
  'auth.2fa_reset',
  'restaurant.self_register',
  'offer.set',
  'offer.end',
  'auth.google_link',
  'subscription.payment.submit',
  'subscription.payment.confirm',
  'subscription.payment.reject',
  'auth.outlet_switch',
  'menu.copy',
  'restaurant.outlet_create',
);

// ---- contact inquiries (D43) -------------------------------------------------------------------
export const INQUIRY_STATUS = list('new', 'read', 'handled');

// ---- subscription payments (D67, manual record: the owner submits a bKash/Nagad TrxID, the super admin confirms) --------------
export const SUBSCRIPTION_PAYMENT_STATUSES = list('pending', 'confirmed', 'rejected');
export const SUBSCRIPTION_PAYMENT_METHODS = list('bkash', 'nagad');

// ---- menu item allergens (D93): the nine that a guest asks about most; shown on the guest's item sheet --------------------------------
export const ALLERGENS = list('milk', 'egg', 'nuts', 'peanuts', 'gluten', 'soy', 'fish', 'shellfish', 'sesame');
