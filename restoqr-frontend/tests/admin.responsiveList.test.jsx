import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import StaffPage from '../src/features/admin/ops/StaffPage.jsx';
import TablesPage from '../src/features/admin/catalog/TablesPage.jsx';
import { renderScreen, mockApi } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

const user = (id, name, role, o = {}) => ({ id, name, email: role === 'waiter' || role === 'kitchen' ? null : `${id}@demo.test`, role, restaurantId: 'r', isActive: true, mustChangePassword: false, hasPin: false, lastLoginAt: null, createdAt: '2026-12-01T00:00:00Z', ...o });
const USERS = { items: [user('o1', 'প্রধান মালিক', 'owner'), user('w1', 'ওয়েটার রহিম', 'waiter', { hasPin: true }), user('k1', 'পুরনো কিচেন', 'kitchen', { isActive: false })], nextCursor: null };
const TABLES = {
  items: [
    { id: 't1', label: 'T1', section: 'নিচতলা', capacity: 4, isActive: true, qrToken: 'a', qrRotatedAt: null },
    { id: 't2', label: 'T2', section: null, capacity: 2, isActive: false, qrToken: 'b', qrRotatedAt: null },
  ],
};

// jsdom has no matchMedia: without it the table (md and up) is shown. Here the viewport is a 390 px phone or a laptop.
const viewport = (wide) => {
  window.matchMedia = vi.fn(() => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
};
afterEach(() => {
  delete window.matchMedia;
});

describe('Staff list on a phone', () => {
  test('below md every person is a card with their facts and a full-size action row; there is no table', async () => {
    viewport(false);
    mockApi({ 'GET /users': USERS });
    renderScreen(<StaffPage />, { user: { id: 'o1', role: 'owner' } });
    const list = await screen.findByRole('list', { name: t('ops.staff.title') });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(3);

    const waiter = cards[1];
    expect(within(waiter).getByText('ওয়েটার রহিম')).toBeInTheDocument();
    expect(within(waiter).getByText(t('roles.waiter'))).toBeInTheDocument();
    expect(within(waiter).getByText(t('ops.staff.pinSet'))).toBeInTheDocument();
    expect(within(waiter).getByText(t('ops.staff.active'))).toBeInTheDocument();
    const buttons = within(waiter).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([t('common.edit'), t('ops.staff.resetPin'), t('ops.staff.deactivate')]);
    for (const b of buttons) expect(b.className).toMatch(/(^| )h-12( |$)/); // 48 px touch target
    expect(within(cards[2]).getByRole('button', { name: new RegExp(t('ops.staff.reactivate')) })).toBeInTheDocument();
  });

  test('the card actions work: Edit opens the dialog', async () => {
    viewport(false);
    mockApi({ 'GET /users': USERS });
    renderScreen(<StaffPage />, { user: { id: 'o1', role: 'owner' } });
    const list = await screen.findByRole('list', { name: t('ops.staff.title') });
    fireEvent.click(within(within(list).getAllByRole('listitem')[1]).getByRole('button', { name: `${t('common.edit')}: ওয়েটার রহিম` }));
    expect(await screen.findByRole('dialog', { name: t('ops.staff.editTitle', { name: 'ওয়েটার রহিম' }) })).toBeInTheDocument();
  });

  test('md and up stays a list of cards (a table does not fit next to the admin sidebar)', async () => {
    viewport(true);
    mockApi({ 'GET /users': USERS });
    renderScreen(<StaffPage />, { user: { id: 'o1', role: 'owner' } });
    const list = await screen.findByRole('list', { name: t('ops.staff.title') });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('Tables list: one tile per table at every width', () => {
  test.each([false, true])('wide=%s: name, section, seats, state and the three actions on each tile; there is no table', async (wide) => {
    viewport(wide);
    mockApi({ 'GET /tables': TABLES });
    renderScreen(<TablesPage />, { user: { role: 'owner' } });
    const list = await screen.findByRole('list', { name: t('catalog.tables.title') });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const [first, second] = within(list).getAllByRole('listitem');

    expect(within(first).getByText('T1')).toBeInTheDocument();
    expect(within(first).getByText('নিচতলা')).toBeInTheDocument();
    expect(within(first).getByText(new RegExp(`${t('catalog.tables.capacity')}: 4`))).toBeInTheDocument();
    expect(within(first).getByText(t('catalog.tables.active'))).toBeInTheDocument();
    expect(within(first).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      t('catalog.tables.editFor', { label: 'T1' }),
      t('catalog.tables.rotateFor', { label: 'T1' }),
      t('catalog.tables.deactivateFor', { label: 'T1' }),
    ]);
    expect(within(second).getByText(t('catalog.tables.inactive'))).toBeInTheDocument();
    expect(within(second).getByRole('button', { name: t('catalog.tables.activateFor', { label: 'T2' }) })).toBeInTheDocument();
  });

  test('an active table shows a QR preview of its own link once the restaurant code is known; an inactive one shows none', async () => {
    viewport(true);
    mockApi({ 'GET /tables': TABLES, 'GET /restaurant': { restaurant: { id: 'r1', name: 'R', slug: 'demo' } } });
    renderScreen(<TablesPage />, { user: { role: 'owner' } });
    const list = await screen.findByRole('list', { name: t('catalog.tables.title') });
    const [first, second] = within(list).getAllByRole('listitem');
    const img = await within(first).findByAltText(t('catalog.print.qrAlt', { label: 'T1' }));
    expect(img).toHaveAttribute('width');
    expect(img).toHaveAttribute('height');
    expect(within(second).queryByRole('img')).not.toBeInTheDocument();
  });

  test('the actions work: New QR asks for confirmation', async () => {
    viewport(false);
    mockApi({ 'GET /tables': TABLES });
    renderScreen(<TablesPage />, { user: { role: 'owner' } });
    fireEvent.click(await screen.findByRole('button', { name: t('catalog.tables.rotateFor', { label: 'T1' }) }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(t('catalog.tables.rotateBody'));
  });

  test('an empty list shows the empty state', async () => {
    viewport(false);
    mockApi({ 'GET /tables': { items: [] } });
    renderScreen(<TablesPage />, { user: { role: 'owner' } });
    await waitFor(() => expect(screen.getByText(t('catalog.tables.emptyTitle'))).toBeInTheDocument());
    expect(screen.queryByRole('list', { name: t('catalog.tables.title') })).not.toBeInTheDocument();
  });
});
