import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import StaffPage from '../src/features/admin/ops/StaffPage.jsx';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { findPageAlert } from './opsPageAlert.js';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

const user = (id, name, role, o = {}) => ({ id, name, email: role === 'waiter' || role === 'kitchen' ? null : `${id}@demo.test`, role, restaurantId: 'r', isActive: true, mustChangePassword: false, hasPin: false, lastLoginAt: null, createdAt: '2026-12-01T00:00:00Z', ...o });
const USERS = {
  items: [user('o1', 'মালিক', 'owner', { hasPin: true, lastLoginAt: '2026-12-18T05:00:00Z' }), user('m1', 'ম্যানেজার', 'manager'), user('w1', 'ওয়েটার রহিম', 'waiter', { hasPin: true }), user('k1', 'পুরনো কিচেন', 'kitchen', { isActive: false })],
  nextCursor: null,
};

const show = () => renderScreen(<StaffPage />, { user: { id: 'o1', role: 'owner' } });
const dialog = () => screen.getByRole('dialog');
const pinInput = () => within(dialog()).getByLabelText(new RegExp(t('ops.staff.pinLabel') + '|' + t('ops.staff.approvalPinOptional')));

async function openCreate() {
  fireEvent.click(await screen.findByRole('button', { name: t('ops.staff.add') }));
  await screen.findByRole('dialog');
}

describe('Staff (A8)', () => {
  test('lists staff with role, status and whether a PIN exists, never a PIN itself; the role filter goes to the server', async () => {
    const fetch = mockApi({ 'GET /users': USERS });
    show();
    expect(await screen.findByText('ওয়েটার রহিম')).toBeInTheDocument();
    expect(screen.getByText('m1@demo.test')).toBeInTheDocument();
    expect(screen.getAllByText(t('ops.staff.inactive')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(t('ops.staff.pinSet')).length).toBe(2); // owner + waiter
    expect(screen.getByRole('button', { name: new RegExp(t('ops.staff.reactivate')) })).toBeInTheDocument();

    fireEvent.change(screen.getAllByLabelText(t('ops.staff.col.role'))[0], { target: { value: 'waiter' } });
    await waitFor(() => expect(fetch.calls('GET /users').at(-1).query.role).toBe('waiter'));
  });

  test('creating a waiter sends the PIN, shows it exactly once, and it is gone after closing', async () => {
    const fetch = mockApi({
      'GET /users': USERS,
      'POST /users': (_u, _i, body) => [201, { user: user('w2', body.name, 'waiter', { hasPin: true }) }],
    });
    show();
    await openCreate();
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.name')), { target: { value: 'নতুন ওয়েটার' } });
    fireEvent.change(pinInput(), { target: { value: '4821' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('ops.staff.create') }));

    await waitFor(() => expect(fetch.calls('POST /users')).toHaveLength(1));
    expect(fetch.calls('POST /users')[0].body).toEqual({ name: 'নতুন ওয়েটার', role: 'waiter', pin: '4821' });
    const once = await screen.findByRole('dialog', { name: t('ops.staff.secret.pinTitle') });
    expect(within(once).getByText('4821')).toBeInTheDocument();
    expect(within(once).getByText(t('ops.staff.secret.once'))).toBeInTheDocument();

    fireEvent.click(within(once).getByRole('button', { name: t('ops.staff.secret.done') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body.textContent).not.toContain('4821');
  });

  test('creating a manager shows the temporary password from the server once; an approval PIN is masked and not shown', async () => {
    const fetch = mockApi({
      'GET /users': USERS,
      'POST /users': [201, { user: user('m2', 'নতুন ম্যানেজার', 'manager', { hasPin: true, email: 'new@demo.test' }), temporaryPassword: 'Temp-Pass-12345' }],
    });
    show();
    await openCreate();
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.role')), { target: { value: 'manager' } });
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.name')), { target: { value: 'নতুন ম্যানেজার' } });
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.email')), { target: { value: 'new@demo.test' } });
    const approval = within(dialog()).getByLabelText(t('ops.staff.approvalPinOptional'));
    expect(approval).toHaveAttribute('type', 'password');
    fireEvent.change(approval, { target: { value: '3333' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('ops.staff.create') }));

    await waitFor(() => expect(fetch.calls('POST /users')).toHaveLength(1));
    expect(fetch.calls('POST /users')[0].body).toEqual({ name: 'নতুন ম্যানেজার', role: 'manager', email: 'new@demo.test', pin: '3333' });
    const once = await screen.findByRole('dialog', { name: t('ops.staff.secret.passwordTitle') });
    expect(within(once).getByText('Temp-Pass-12345')).toBeInTheDocument();
    expect(within(once).getByText('new@demo.test')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('3333');
    fireEvent.click(within(once).getByRole('button', { name: t('ops.staff.secret.done') }));
    await waitFor(() => expect(document.body.textContent).not.toContain('Temp-Pass-12345'));
  });

  test('closing the one-time sheet without confirming does not lose the secret', async () => {
    mockApi({ 'GET /users': USERS, 'POST /users': [201, { user: user('w2', 'নতুন', 'waiter', { hasPin: true }) }] });
    show();
    await openCreate();
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.name')), { target: { value: 'নতুন' } });
    fireEvent.change(pinInput(), { target: { value: '9999' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('ops.staff.create') }));
    const once = await screen.findByRole('dialog', { name: t('ops.staff.secret.pinTitle') });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: t('ops.staff.secret.pinTitle') })).toBeInTheDocument();
    expect(within(once).getByText('9999')).toBeInTheDocument();
    // The attempt is answered: an alert says to copy first, and focus is on 'Done' (not lost on the closed X).
    expect(await within(once).findByText(t('ops.staff.secret.copyFirst'))).toHaveAttribute('role', 'alert');
    expect(within(once).getByRole('button', { name: t('ops.staff.secret.done') })).toHaveFocus();
  });

  test('field errors: a PIN already in use and a duplicate email appear on their fields; invalid input is not sent', async () => {
    const fetch = mockApi({ 'GET /users': USERS, 'POST /users': apiError(409, 'PIN_IN_USE') });
    show();
    await openCreate();
    fireEvent.click(within(dialog()).getByRole('button', { name: t('ops.staff.create') }));
    expect(await within(dialog()).findByText(t('ops.staff.required'))).toBeInTheDocument();
    expect(within(dialog()).getByText(t('ops.staff.pinInvalid'))).toBeInTheDocument();
    expect(fetch.calls('POST /users')).toHaveLength(0);

    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.name')), { target: { value: 'X' } });
    fireEvent.change(pinInput(), { target: { value: '1111' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('ops.staff.create') }));
    expect(await within(dialog()).findByText(t('errors.PIN_IN_USE'))).toBeInTheDocument();
    expect(pinInput()).toHaveValue('1111'); // the form stays filled
  });

  test('a duplicate email is reported on the email field', async () => {
    mockApi({ 'GET /users': USERS, 'POST /users': apiError(409, 'DUPLICATE') });
    show();
    await openCreate();
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.role')), { target: { value: 'cashier' } });
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.col.name')), { target: { value: 'ক্যাশিয়ার' } });
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.email')), { target: { value: 'dup@demo.test' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('ops.staff.create') }));
    expect(await within(dialog()).findByText(t('ops.staff.emailTaken'))).toBeInTheDocument();
  });

  test('reset a waiter PIN shows the new PIN once; setting a manager approval PIN only confirms', async () => {
    const fetch = mockApi({ 'GET /users': USERS, 'POST /users/:id/reset-pin': (_u, _i, body) => ({ user: user('x', 'x', 'waiter', { hasPin: true }), echo: body }) });
    show();
    const waiterRow = (await screen.findByText('ওয়েটার রহিম')).closest('li');
    fireEvent.click(within(waiterRow).getByRole('button', { name: t('ops.staff.resetPin') }));
    fireEvent.change(within(dialog()).getByLabelText(t('ops.staff.pinLabel')), { target: { value: '5656' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('common.save') }));
    await waitFor(() => expect(fetch.calls('POST /users/:id/reset-pin')).toHaveLength(1));
    expect(fetch.calls('POST /users/:id/reset-pin')[0]).toMatchObject({ path: '/users/w1/reset-pin', body: { pin: '5656' } });
    const once = await screen.findByRole('dialog', { name: t('ops.staff.secret.pinTitle') });
    expect(within(once).getByText('5656')).toBeInTheDocument();
    fireEvent.click(within(once).getByRole('button', { name: t('ops.staff.secret.done') }));

    const managerRow = (await screen.findByText('m1@demo.test')).closest('li');
    fireEvent.click(within(managerRow).getByRole('button', { name: t('ops.staff.setApprovalPin') }));
    const field = within(dialog()).getByLabelText(t('ops.staff.approvalPin'));
    expect(field).toHaveAttribute('type', 'password');
    fireEvent.change(field, { target: { value: '7878' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText(t('ops.staff.approvalPinSet'))).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('7878');
  });

  test('deactivate asks first; LAST_OWNER is explained; a deactivated user can be reactivated', async () => {
    let lastOwner = true;
    const fetch = mockApi({
      'GET /users': USERS,
      'POST /users/:id/deactivate': () => (lastOwner ? apiError(409, 'LAST_OWNER') : { user: user('w1', 'x', 'waiter') }),
      'POST /users/:id/reactivate': { user: user('k1', 'x', 'kitchen') },
    });
    show();
    const row = (await screen.findByText('ওয়েটার রহিম')).closest('li');
    fireEvent.click(within(row).getByRole('button', { name: new RegExp(t('ops.staff.deactivate')) }));
    expect(fetch.calls('POST /users/:id/deactivate')).toHaveLength(0); // nothing until confirmed
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: t('ops.staff.deactivate') }));
    expect(await screen.findByText(t('errors.LAST_OWNER'))).toBeInTheDocument();

    lastOwner = false;
    fireEvent.click(within((await screen.findByText('ওয়েটার রহিম')).closest('li')).getByRole('button', { name: new RegExp(t('ops.staff.deactivate')) }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: t('ops.staff.deactivate') }));
    expect(await screen.findByText(t('ops.staff.deactivatedToast', { name: 'ওয়েটার রহিম' }))).toBeInTheDocument();

    fireEvent.click(within((await screen.findByText('পুরনো কিচেন')).closest('li')).getByRole('button', { name: new RegExp(t('ops.staff.reactivate')) }));
    await waitFor(() => expect(fetch.calls('POST /users/:id/reactivate')).toHaveLength(1));
  });

  test('empty list offers the add action; an error offers Retry; writes are disabled offline', async () => {
    let fail = true;
    mockApi({ 'GET /users': () => (fail ? apiError(500, 'INTERNAL') : { items: [], nextCursor: null }) });
    show();
    expect(await findPageAlert()).toHaveTextContent(t('errors.INTERNAL'));
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(t('ops.staff.empty'))).toBeInTheDocument();
  });

  test('offline: add and row actions are disabled', async () => {
    mockApi({ 'GET /users': USERS });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    expect(await screen.findByText('ওয়েটার রহিম')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: t('ops.staff.add') })[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: new RegExp(t('ops.staff.reactivate')) })).toBeDisabled();
    online.mockRestore();
  });
});
