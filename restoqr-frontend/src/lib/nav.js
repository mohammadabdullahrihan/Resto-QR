// The apps a signed-in role can switch between (top bar of StaffLayout). Admin sub-navigation
// (menu, tables, reports …) belongs to the admin shell, not here.
const APPS = {
  admin: { to: '/admin', labelKey: 'nav.admin' },
  waiter: { to: '/staff/waiter', labelKey: 'nav.waiter' },
  kitchen: { to: '/staff/kitchen', labelKey: 'nav.kitchen' },
  cashier: { to: '/staff/cashier', labelKey: 'nav.cashier' },
  super: { to: '/super', labelKey: 'nav.super' },
};

const BY_ROLE = {
  owner: ['admin', 'waiter', 'kitchen', 'cashier'],
  manager: ['admin', 'waiter', 'kitchen', 'cashier'],
  waiter: ['waiter'],
  kitchen: ['kitchen'],
  cashier: ['cashier'],
  superadmin: ['super'],
};

export const appsFor = (role) => (BY_ROLE[role] ?? []).map((k) => APPS[k]);

// Where each role lands after sign-in.
export const HOME_BY_ROLE = {
  waiter: '/staff/waiter',
  kitchen: '/staff/kitchen',
  cashier: '/staff/cashier',
  manager: '/admin',
  owner: '/admin',
  superadmin: '/super',
};
