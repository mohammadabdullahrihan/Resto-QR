import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import StaffPage from '../src/features/admin/ops/StaffPage.jsx';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

const user = (id, name, role, o = {}) => ({ id, name, email: role === 'waiter' || role === 'kitchen' ? null : `${id}@demo.test`, role, restaurantId: 'r', isActive: true, mustChangePassword: false, hasPin: false, lastLoginAt: null, createdAt: '2026-12-01T00:00:00Z', ...o });
const USERS = {
  items: [user('o1', 'প্রধান মালিক', 'owner', { hasPin: true }), user('m1', 'রুবেল', 'manager'), user('w1', 'ওয়েটার রহিম', 'waiter', { hasPin: true }), user('c1', 'ক্যাশিয়ার করিম', 'cashier')],
  nextCursor: null,
};

const show = () => renderScreen(<StaffPage />, { user: { id: 'o1', role: 'owner' } });
const dialog = () => screen.getByRole('dialog');
const editButton = async (name) => {
  const row = (await screen.findByText(name)).closest('tr');
  return within(row).getByRole('button', { name: `${t('common.edit')}: ${name}` });
};
const optionValues = (select) => within(select).getAllByRole('option').map((o) => o.value);
const roleField = () => within(dialog()).getByLabelText(t('ops.staff.col.role'));
const nameField = () => within(dialog()).getByLabelText(t('ops.staff.col.name'));
const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: t('common.save') }));

describe('Staff edit (A8)', () => {
  test('renames and changes the role within the PIN group: both fields are sent, the list is refreshed, the person is told they will be signed out', async () => {
    const fetch = mockApi({
      'GET /users': USERS,
      'PATCH /users/:id': (_u, _i, body) => ({ user: user('w1', body.name ?? 'ওয়েটার রহিম', body.role ?? 'waiter', { hasPin: true }) }),
    });
    show();
    fireEvent.click(await editButton('ওয়েটার রহিম'));
    await screen.findByRole('dialog', { name: t('ops.staff.editTitle', { name: 'ওয়েটার রহিম' }) });
    expect(nameField()).toHaveValue('ওয়েটার রহিম');
    expect(optionValues(roleField())).toEqual(['waiter', 'kitchen']); // never owner/manager/cashier from here
    expect(within(dialog()).queryByText(t('ops.staff.roleChangeWarning'))).not.toBeInTheDocument();

    fireEvent.change(nameField(), { target: { value: '  কিচেন রহিম ' } });
    fireEvent.change(roleField(), { target: { value: 'kitchen' } });
    expect(within(dialog()).getByText(t('ops.staff.roleChangeWarning'))).toBeInTheDocument();
    const before = fetch.calls('GET /users').length;
    save();

    await waitFor(() => expect(fetch.calls('PATCH /users/:id')).toHaveLength(1));
    expect(fetch.calls('PATCH /users/:id')[0]).toMatchObject({ path: '/users/w1', body: { name: 'কিচেন রহিম', role: 'kitchen' } });
    expect(await screen.findByText(t('ops.staff.updatedToast', { name: 'কিচেন রহিম' }))).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(fetch.calls('GET /users').length).toBeGreaterThan(before)); // react-query invalidation
  });

  test('sends only what changed', async () => {
    const fetch = mockApi({ 'GET /users': USERS, 'PATCH /users/:id': { user: user('c1', 'নতুন নাম', 'cashier') } });
    show();
    fireEvent.click(await editButton('ক্যাশিয়ার করিম'));
    expect(optionValues(roleField())).toEqual(['cashier', 'manager']);
    fireEvent.change(nameField(), { target: { value: 'নতুন নাম' } });
    save();
    await waitFor(() => expect(fetch.calls('PATCH /users/:id')).toHaveLength(1));
    expect(fetch.calls('PATCH /users/:id')[0].body).toEqual({ name: 'নতুন নাম' });
  });

  test('nothing changed: no request, a hint instead; an empty name is refused on the field', async () => {
    const fetch = mockApi({ 'GET /users': USERS });
    show();
    fireEvent.click(await editButton('রুবেল'));
    expect(optionValues(roleField())).toEqual(['cashier', 'manager']);
    save();
    expect(await screen.findByText(t('ops.staff.nothingChanged'))).toBeInTheDocument();
    fireEvent.change(nameField(), { target: { value: '   ' } });
    save();
    expect(await within(dialog()).findByText(t('ops.staff.required'))).toBeInTheDocument();
    expect(fetch.calls('PATCH /users/:id')).toHaveLength(0);
  });

  test('the owner can be renamed but their role is fixed', async () => {
    const fetch = mockApi({ 'GET /users': USERS, 'PATCH /users/:id': { user: user('o1', 'বস', 'owner') } });
    show();
    fireEvent.click(await editButton('প্রধান মালিক'));
    expect(roleField()).toBeDisabled();
    expect(optionValues(roleField())).toEqual(['owner']);
    expect(within(dialog()).getByText(t('ops.staff.ownerRoleFixed'))).toBeInTheDocument();
    fireEvent.change(nameField(), { target: { value: 'বস' } });
    save();
    await waitFor(() => expect(fetch.calls('PATCH /users/:id')).toHaveLength(1));
    expect(fetch.calls('PATCH /users/:id')[0].body).toEqual({ name: 'বস' });
  });

  test('server errors are mapped to messages in the dialog, which stays open and filled', async () => {
    let next = apiError(403, 'ROLE_FORBIDDEN');
    mockApi({ 'GET /users': USERS, 'PATCH /users/:id': () => next });
    show();
    fireEvent.click(await editButton('ওয়েটার রহিম'));
    fireEvent.change(nameField(), { target: { value: 'অন্য নাম' } });
    save();
    expect(await within(dialog()).findByText(t('errors.ROLE_FORBIDDEN'))).toBeInTheDocument();
    expect(nameField()).toHaveValue('অন্য নাম');

    next = apiError(400, 'VALIDATION_ERROR', [{ path: 'role', message: 'cannot switch between email and PIN staff' }]);
    fireEvent.change(roleField(), { target: { value: 'kitchen' } });
    save();
    expect(await within(dialog()).findByText(t('errors.VALIDATION_ERROR'))).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('cannot switch between');
  });

  test('offline: the Edit button is disabled', async () => {
    mockApi({ 'GET /users': USERS });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    expect(await editButton('ওয়েটার রহিম')).toBeDisabled();
    online.mockRestore();
  });
});
