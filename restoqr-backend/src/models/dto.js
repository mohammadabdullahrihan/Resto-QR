// Response mappers. Every API response that includes a user or restaurant goes through one of
// these. They are ALLOWLISTS: a field added to a schema later (a hash, a lock counter, a TOTP
// secret...) is NOT exposed until someone deliberately adds it here and a test is updated.

const idOf = (v) => (v == null ? null : String(v._id ?? v.id ?? v));

/** A staff/admin account as the client may see it. Never includes secrets or lockout state. */
export function toPublicUser(u) {
  return {
    id: idOf(u),
    name: u.name,
    email: u.email ?? null,
    role: u.role,
    restaurantId: u.restaurantId ? idOf(u.restaurantId) : null,
    isActive: u.isActive !== false,
    mustChangePassword: u.mustChangePassword === true,
    avatarUrl: u.avatarUrl ?? null,
    isGroupOwner: Boolean(u.groupId && u.role === 'owner'), // D71: the group id itself never leaves the server
  };
}

const logoOf = (l) =>
  l && l.url ? { publicId: l.publicId ?? null, url: l.url, width: l.width ?? null, height: l.height ?? null } : null;

/**
 * What an anonymous customer scanning a table QR may know about the restaurant.
 * No plan, billing status, phone or internal settings.
 */
export function toPublicRestaurant(r) {
  return {
    id: idOf(r),
    name: r.name,
    slug: r.slug,
    logo: logoOf(r.logo),
    vatPercent: r.vatPercent ?? 0,
    serviceChargePercent: r.serviceChargePercent ?? 0,
    ordersEnabled: r.settings?.ordersEnabled !== false,
  };
}

/** The restaurant as its own staff see it (owner settings screen, staff apps). */
export function toTenantRestaurant(r) {
  return {
    ...toPublicRestaurant(r),
    phone: r.phone ?? null,
    address: r.address ?? null,
    timezone: r.timezone ?? 'Asia/Dhaka',
    settings: {
      requireWaiterConfirm: r.settings?.requireWaiterConfirm !== false,
      ordersEnabled: r.settings?.ordersEnabled !== false,
    },
    plan: r.plan,
    subscriptionStatus: r.subscriptionStatus,
    paidUntil: r.paidUntil ?? null,
  };
}

/**
 * The restaurant as waiter, kitchen and cashier may see it (05 §3.1: name and rates, not the plan,
 * billing status or contact details). Also what the live `settings:updated` event carries.
 */
export function toFloorRestaurant(r) {
  return {
    ...toPublicRestaurant(r),
    settings: {
      requireWaiterConfirm: r.settings?.requireWaiterConfirm !== false,
      ordersEnabled: r.settings?.ordersEnabled !== false,
    },
  };
}

/** Platform view of a restaurant (superadmin screens). */
export function toSuperRestaurant(r) {
  return { ...toTenantRestaurant(r), createdAt: r.createdAt ?? null };
}

/** One idle free restaurant on the platform's clean-up list (D86). Allowlist: no phone, settings, owner or any order or user content. */
export function toIdleRestaurant({ restaurant, lastOrderAt, lastLoginAt, lastActivityAt, orders, idleDays }) {
  return {
    id: idOf(restaurant),
    name: restaurant.name,
    slug: restaurant.slug,
    createdAt: restaurant.createdAt ?? null,
    lastOrderAt: lastOrderAt ?? null,
    lastLoginAt: lastLoginAt ?? null,
    lastActivityAt,
    orders,
    idleDays,
  };
}

/** Platform view of one restaurant's detail: the restaurant plus its outlet group (D71). `siblings` are the OTHER restaurants of the group. */
export function toSuperRestaurantDetail(r, siblings = []) {
  return {
    ...toSuperRestaurant(r),
    groupId: r.groupId ? idOf(r.groupId) : null,
    outlets: siblings.map((s) => ({ id: idOf(s), name: s.name, slug: s.slug })),
  };
}

/** One outlet in the group owner's switcher (D71). Allowlist: no plan, phone, settings or group id. */
export function toOutletSummary(r, currentId) {
  return {
    id: idOf(r),
    name: r.name,
    slug: r.slug,
    isCurrent: String(idOf(r)) === String(currentId),
    subscriptionStatus: r.subscriptionStatus,
    paidUntil: r.paidUntil ?? null,
  };
}

/** One outlet's row of the group's combined sales (D71). `sales` is a salesReport result; money is integer paisa. */
export function toOutletSales(r, sales) {
  return { id: idOf(r), name: r.name, orders: sales.orders, gross: sales.gross, refunds: sales.refunds, net: sales.net };
}

/** The same row for today's overview, with the number of tables that have an open bill. */
export function toOutletToday(r, sales, openTables) {
  return { ...toOutletSales(r, sales), openTables };
}

/** One location of the owner's group on the subscription page (D76). Allowlist: no plan, phone, settings or group id. */
export function toSubscriptionOutlet(r, currentId) {
  return {
    id: idOf(r),
    name: r.name,
    slug: r.slug,
    subscriptionStatus: r.subscriptionStatus,
    paidUntil: r.paidUntil ?? null,
    current: String(idOf(r)) === String(currentId),
  };
}

/** What renewing every non-suspended location together costs (D76); all four numbers are computed by the server. */
export function toSubscriptionPackage(p) {
  return p ? { discountPercent: p.discountPercent, count: p.count, totalPaisa: p.totalPaisa, plainTotalPaisa: p.plainTotalPaisa } : null;
}

/**
 * A subscription payment as the restaurant's owner sees it (D67). Not the reviewer's id, not the submitter's. `covers` (D76) are the locations it
 * renews, as restaurant documents the caller looked up (the payer itself when it names none); only id and name are used.
 */
export function toTenantSubscriptionPayment(p, covers = []) {
  return {
    id: idOf(p),
    method: p.method,
    trxId: p.trxId,
    senderNumber: p.senderNumber,
    expectedPaisa: p.expectedPaisa,
    status: p.status,
    rejectReason: p.rejectReason ?? null,
    periodStart: p.periodStart ?? null,
    periodEnd: p.periodEnd ?? null,
    createdAt: p.createdAt ?? null,
    reviewedAt: p.reviewedAt ?? null,
    covers: covers.map((r) => ({ id: idOf(r), name: r.name })),
  };
}

/** The same payment for the super admin's queue, with the restaurant it belongs to (`restaurant` is the restaurant document or null if it is gone). */
export function toSuperSubscriptionPayment(p, restaurant, covers = []) {
  return {
    ...toTenantSubscriptionPayment(p),
    covers: covers.map((r) => ({ id: idOf(r), name: r.name, slug: r.slug })),
    restaurantId: idOf(p.restaurantId),
    restaurant: restaurant ? { id: idOf(restaurant), name: restaurant.name, slug: restaurant.slug } : null,
    reviewedBy: p.reviewedBy ? idOf(p.reviewedBy) : null,
  };
}

/** A contact-form message or site-chat lead for the super admin's inbox (allowlist: nothing else of the document leaves the server). */
export function toInquiry(i) {
  return {
    id: String(i._id),
    name: i.name,
    phone: i.phone,
    email: i.email ?? null,
    restaurantName: i.restaurantName ?? null,
    message: i.message,
    lang: i.lang,
    source: i.source ?? 'contact', // rows from before D79 have no value
    status: i.status,
    createdAt: i.createdAt ?? null,
    readAt: i.readAt ?? null,
    handledAt: i.handledAt ?? null,
  };
}

const percentOff = (regular, offer) => Math.round(((regular - offer) * 100) / regular);

/** The running offer as the public website sees it (allowlist; no ids, no audit data). */
export function toPublicOffer(o) {
  return {
    regularPaisa: o.regularPaisa,
    offerPaisa: o.offerPaisa,
    savePaisa: o.regularPaisa - o.offerPaisa,
    percentOff: percentOff(o.regularPaisa, o.offerPaisa),
    endsAt: new Date(o.endsAt).toISOString(),
    labelBn: o.labelBn ?? null,
    labelEn: o.labelEn ?? null,
  };
}

/** The offer for the super admin's screen: the public fields plus whether it is switched on and really running. */
export function toSuperOffer(o, now = new Date()) {
  return {
    ...toPublicOffer(o),
    active: o.active,
    running: Boolean(o.active && o.endsAt > now),
    startedAt: o.startedAt ?? null,
    endedAt: o.endedAt ?? null,
    updatedAt: o.updatedAt ?? null,
  };
}

/** Staff list/detail row for owner & manager screens. Never includes any hash. */
export function toStaffUser(u) {
  return {
    ...toPublicUser(u),
    hasPin: !!u.pinHash,
    lastLoginAt: u.lastLoginAt ?? null,
    createdAt: u.createdAt ?? null,
  };
}

export function toCategory(c) {
  return { id: idOf(c), nameBn: c.nameBn, nameEn: c.nameEn ?? null, sortOrder: c.sortOrder ?? 0, isActive: c.isActive !== false };
}

export function toMenuItem(i) {
  const img = i.image;
  return {
    id: idOf(i),
    categoryId: idOf(i.categoryId),
    nameBn: i.nameBn,
    nameEn: i.nameEn ?? null,
    descriptionBn: i.descriptionBn ?? null,
    price: i.price,
    image: img?.url ? { publicId: img.publicId ?? null, url: img.url, width: img.width ?? null, height: img.height ?? null, version: img.version ?? null } : null,
    variants: (i.variants ?? []).map((v) => ({ id: idOf(v), name: v.name, priceDelta: v.priceDelta })),
    isAvailable: i.isAvailable !== false,
    isActive: i.isActive !== false,
    prepTimeMin: i.prepTimeMin ?? null,
    stockQty: i.stockQty ?? null, // staff only: the guest menu says sold out or not, never how many
    tags: i.tags ?? [],
    allergens: i.allergens ?? [],
    sortOrder: i.sortOrder ?? 0,
  };
}

/** Table row for staff. The QR token (what gets printed) is only for those who manage tables. */
export function toTable(t, { includeQr = false } = {}) {
  return {
    id: idOf(t),
    label: t.label,
    kind: t.kind ?? 'dine',
    section: t.section ?? null,
    capacity: t.capacity,
    isActive: t.isActive !== false,
    ...(includeQr && { qrToken: t.qrToken, qrRotatedAt: t.qrRotatedAt ?? null }),
  };
}

/** A menu item as a customer sees it: no internal flags, no sort order, no Cloudinary public id. */
export function toPublicMenuItem(i) {
  const img = i.image;
  return {
    id: idOf(i),
    nameBn: i.nameBn,
    nameEn: i.nameEn ?? null,
    descriptionBn: i.descriptionBn ?? null,
    price: i.price,
    image: img?.url ? { url: img.url, width: img.width ?? null, height: img.height ?? null } : null,
    variants: (i.variants ?? []).map((v) => ({ id: idOf(v), name: v.name, priceDelta: v.priceDelta })),
    isAvailable: i.isAvailable !== false,
    prepTimeMin: i.prepTimeMin ?? null,
    tags: i.tags ?? [],
    allergens: i.allergens ?? [],
  };
}

export const toPublicTable = (t) => ({ id: idOf(t), label: t.label, section: t.section ?? null, kind: t.kind ?? 'dine' });

const dateOrNull = (d) => d ?? null;

/** An order as staff see it (waiter inbox, KDS, cashier). Never includes internal ids of other tenants. */
export function toStaffOrder(o) {
  return {
    id: idOf(o),
    orderNo: o.orderNo,
    orderDate: o.orderDate,
    tableId: idOf(o.tableId),
    sessionId: idOf(o.sessionId),
    source: o.source,
    status: o.status,
    items: o.items.map((i) => ({
      id: idOf(i),
      menuItemId: idOf(i.menuItemId),
      name: i.nameSnapshot,
      variant: i.variantSnapshot ? { id: i.variantSnapshot.variantId ? String(i.variantSnapshot.variantId) : null, name: i.variantSnapshot.name, priceDelta: i.variantSnapshot.priceDelta } : null,
      unitPrice: i.unitPrice,
      qty: i.qty,
      note: i.note ?? null,
      lineTotal: i.lineTotal,
      status: i.status,
    })),
    subtotal: o.subtotal,
    vat: o.vat,
    serviceCharge: o.serviceCharge,
    discount: o.discount,
    total: o.total,
    vatPercent: o.vatPercentSnapshot,
    serviceChargePercent: o.serviceChargePercentSnapshot,
    clientOrderId: o.clientOrderId ?? null,
    tableNote: o.tableNote ?? null,
    placedAt: o.placedAt,
    confirmedAt: dateOrNull(o.confirmedAt),
    rejectedAt: dateOrNull(o.rejectedAt),
    rejectionReasonCode: o.rejectionReasonCode ?? null,
    rejectionNote: o.rejectionNote ?? null,
    cancelledAt: dateOrNull(o.cancelledAt),
    cancelReasonCode: o.cancelReasonCode ?? null,
    preparingAt: dateOrNull(o.preparingAt),
    readyAt: dateOrNull(o.readyAt),
    servedAt: dateOrNull(o.servedAt),
    paidAt: dateOrNull(o.paidAt),
    paymentId: idOf(o.paymentId), // lets the cashier raise a refund from any device (the payment's own record stays server-side)
  };
}

/** An order as the customer who placed it sees it: money and progress, nothing internal. */
export function toCustomerOrder(o) {
  return {
    id: idOf(o),
    orderNo: o.orderNo,
    status: o.status,
    items: o.items.map((i) => ({
      name: i.nameSnapshot,
      variant: i.variantSnapshot?.name ?? null,
      unitPrice: i.unitPrice,
      qty: i.qty,
      note: i.note ?? null,
      lineTotal: i.lineTotal,
      status: i.status,
    })),
    subtotal: o.subtotal,
    vat: o.vat,
    serviceCharge: o.serviceCharge,
    total: o.total,
    tableNote: o.tableNote ?? null,
    etaMin: o.etaMin ?? null,
    placedAt: o.placedAt,
    confirmedAt: dateOrNull(o.confirmedAt),
    preparingAt: dateOrNull(o.preparingAt),
    readyAt: dateOrNull(o.readyAt),
    servedAt: dateOrNull(o.servedAt),
    rejectionReasonCode: o.rejectionReasonCode ?? null,
    rejectionNote: o.rejectionNote ?? null,
    cancelledAt: dateOrNull(o.cancelledAt),
  };
}

/** What the kitchen display needs to cook: no prices, totals or payment data. */
export function toKitchenOrder(o, tableLabel) {
  return {
    id: idOf(o),
    orderNo: o.orderNo,
    tableId: idOf(o.tableId),
    ...(tableLabel !== undefined && { tableLabel }),
    status: o.status,
    items: o.items.map((i) => ({ id: idOf(i), menuItemId: idOf(i.menuItemId), name: i.nameSnapshot, variant: i.variantSnapshot?.name ?? null, qty: i.qty, note: i.note ?? null, status: i.status })),
    tableNote: o.tableNote ?? null,
    placedAt: o.placedAt,
    confirmedAt: dateOrNull(o.confirmedAt),
    preparingAt: dateOrNull(o.preparingAt),
    readyAt: dateOrNull(o.readyAt),
  };
}

export function toCall(c, tableLabel) {
  return {
    id: idOf(c),
    tableId: idOf(c.tableId),
    tableLabel: tableLabel ?? null,
    type: c.type,
    status: c.status,
    createdAt: c.createdAt,
    handledAt: c.handledAt ?? null,
  };
}

/** A guest's rating as the owner sees it: stars, the words, which order and table. No identity exists to leak. */
export function toFeedback(f) {
  return { id: idOf(f), orderId: idOf(f.orderId), orderNo: f.orderNo, tableLabel: f.tableLabel ?? null, rating: f.rating, comment: f.comment ?? null, createdAt: f.createdAt };
}

/** What the guest gets back after rating: only their own stars and words. */
export function toGuestFeedback(f) {
  return { id: idOf(f), rating: f.rating, comment: f.comment ?? null, at: f.createdAt };
}

/** One row of the cashier's open-tables list. */
export function toSessionSummary({ session, tableLabel, tableKind, orderCount, runningTotal, orderNo }) {
  return {
    id: idOf(session),
    tableId: idOf(session.tableId),
    tableLabel: tableLabel ?? null,
    tableKind: tableKind ?? 'dine',
    ...(orderNo != null && { orderNo }),
    status: session.status,
    openedAt: session.openedAt,
    orderCount,
    runningTotal,
  };
}

/**
 * A session with its bill. `due` is what is still owed (accepted, unpaid orders); `paid` what was
 * already settled. Orders that are not billable (`placed`, cancelled, rejected) are listed but
 * flagged, so the cashier sees why they are not in the total.
 */
export function toSessionBill({ session, tableLabel, tableKind, bill }) {
  return {
    session: {
      id: idOf(session),
      tableId: idOf(session.tableId),
      tableLabel: tableLabel ?? null,
      tableKind: tableKind ?? 'dine',
      status: session.status,
      openedAt: session.openedAt,
      closedAt: dateOrNull(session.closedAt),
    },
    bill: {
      orders: bill.lines.map(({ order, billable }) => ({ ...toStaffOrder(order), billable })),
      subtotal: bill.due.subtotal,
      vat: bill.due.vat,
      serviceCharge: bill.due.serviceCharge,
      discount: bill.due.discount,
      total: bill.due.total,
      paid: bill.paid,
      unservedCount: bill.unservedCount,
    },
  };
}

/** A payment as the cashier sees it (and prints it). `receivedBy` is the staff member's id. */
export function toPayment(p) {
  return {
    id: idOf(p),
    sessionId: idOf(p.sessionId),
    orderIds: p.orderIds.map(String),
    method: p.method,
    amount: p.amount,
    tip: p.tip ?? 0,
    tendered: p.tendered ?? null,
    change: p.change ?? null,
    trxId: p.trxId ?? null,
    refundedAmount: p.refundedAmount,
    receivedBy: idOf(p.receivedBy),
    paidAt: p.paidAt,
  };
}

/** What a cashier may know about an approver for the "manager PIN" dropdown: who, never anything secret. */
export const toApprover = (u) => ({ id: idOf(u), name: u.name, role: u.role });

export function toRefund(r) {
  return {
    id: idOf(r),
    paymentId: idOf(r.paymentId),
    orderId: idOf(r.orderId),
    amount: r.amount,
    reasonCode: r.reasonCode,
    note: r.note ?? null,
    status: r.status,
    requestedBy: idOf(r.requestedBy),
    requestedAt: r.createdAt,
    decidedBy: r.decidedBy ? idOf(r.decidedBy) : null,
    decidedVia: r.decidedVia ? idOf(r.decidedVia) : null,
    decidedAt: dateOrNull(r.decidedAt),
    decisionNote: r.decisionNote ?? null,
  };
}

// Audit rows are written by our own code, but they are also a place where a future change could
// slip a secret in. Whatever is stored, these key names never leave the server.
const SECRET_KEY = /hash|secret|token|password|pin|totp/i;
const redact = (v) => {
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET_KEY.test(k)).map(([k, x]) => [k, redact(x)]));
  }
  return v;
};

/** One line of the audit trail. `actor` is the user document (name/role) or undefined if it is gone. */
export function toAuditEntry(a, actor, context = null) {
  return {
    id: idOf(a),
    action: a.action,
    entity: a.entity ?? null,
    entityId: a.entityId ? idOf(a.entityId) : null,
    actorId: a.actorId ? idOf(a.actorId) : null,
    actorName: actor?.name ?? null,
    actorRole: actor?.role ?? null,
    before: a.before == null ? null : redact(a.before.toObject?.() ?? a.before),
    after: a.after == null ? null : redact(a.after.toObject?.() ?? a.after),
    ip: a.ip ?? null,
    context: context ?? null, // the order, table, payment and refund details the owner reads the entry with; allowlisted in audit.service.js
    createdAt: a.createdAt,
  };
}
