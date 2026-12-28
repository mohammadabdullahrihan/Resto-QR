import { configure, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import SettingsPage from '../src/features/admin/ops/SettingsPage.jsx';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { findPageAlert } from './opsPageAlert.js';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

const RESTAURANT = {
  id: 'r1', name: 'ডেমো রেস্টুরেন্ট', slug: 'demo', logo: null, vatPercent: 5, serviceChargePercent: 10, ordersEnabled: true,
  phone: '01700000000', address: 'ঢাকা', timezone: 'Asia/Dhaka', settings: { requireWaiterConfirm: true, ordersEnabled: true }, plan: 'free', subscriptionStatus: 'active',
};
const show = () => renderScreen(<SettingsPage />, { user: { role: 'owner' } });
const field = (label) => screen.findByLabelText(label);

describe('Restaurant settings (A9)', () => {
  test('loads the profile, rates and switches; the sample bill uses the shared pricing helper', async () => {
    mockApi({ 'GET /restaurant': { restaurant: RESTAURANT } });
    show();
    expect(await field(t('ops.settings.name'))).toHaveValue('ডেমো রেস্টুরেন্ট');
    expect(screen.getByLabelText(t('ops.settings.vat'))).toHaveValue('5');
    expect(screen.getByLabelText(t('ops.settings.serviceCharge'))).toHaveValue('10');
    expect(screen.getByRole('switch', { name: new RegExp(t('ops.settings.ordersEnabled')) })).toBeChecked();
    // ৳1,000 + 5% VAT + 10% service = ৳1,150
    expect(screen.getByText('৳1,150')).toBeInTheDocument();
    expect(screen.getByText('৳50')).toBeInTheDocument();
  });

  test('saves only what changed (percent as a number, switches as booleans) and confirms', async () => {
    const fetch = mockApi({
      'GET /restaurant': { restaurant: RESTAURANT },
      'PATCH /restaurant': (_u, _i, body) => ({ restaurant: { ...RESTAURANT, vatPercent: body.vatPercent, settings: { requireWaiterConfirm: true, ordersEnabled: false } } }),
    });
    show();
    fireEvent.change(await field(t('ops.settings.vat')), { target: { value: '7.5' } });
    fireEvent.click(screen.getByRole('switch', { name: new RegExp(t('ops.settings.ordersEnabled')) }));
    fireEvent.click(screen.getByRole('button', { name: t('common.save') }));
    await waitFor(() => expect(fetch.calls('PATCH /restaurant')).toHaveLength(1));
    expect(fetch.calls('PATCH /restaurant')[0].body).toEqual({ vatPercent: 7.5, ordersEnabled: false });
    expect(await screen.findByText(t('ops.settings.saved'))).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: new RegExp(t('ops.settings.ordersEnabled')) })).not.toBeChecked();
  });

  test('rejects a bad percentage before sending and says nothing changed when nothing did', async () => {
    const fetch = mockApi({ 'GET /restaurant': { restaurant: RESTAURANT } });
    show();
    fireEvent.change(await field(t('ops.settings.serviceCharge')), { target: { value: '12.345' } });
    fireEvent.click(screen.getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText(t('ops.settings.percentInvalid'))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t('ops.settings.serviceCharge')), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText(t('ops.settings.percentInvalid'))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t('ops.settings.serviceCharge')), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText(t('ops.settings.nothingChanged'))).toBeInTheDocument();
    expect(fetch.calls('PATCH /restaurant')).toHaveLength(0);
  });

  test('a server validation error lands on its field and the form stays filled', async () => {
    mockApi({
      'GET /restaurant': { restaurant: RESTAURANT },
      'PATCH /restaurant': apiError(400, 'VALIDATION_ERROR', [{ path: 'phone', message: 'too long' }]),
    });
    show();
    fireEvent.change(await field(t('ops.settings.phone')), { target: { value: '017' } });
    fireEvent.click(screen.getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText(t('errors.VALIDATION_ERROR'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('ops.settings.phone'))).toHaveValue('017');
    expect(screen.getByLabelText(t('ops.settings.phone'))).toHaveAttribute('aria-invalid', 'true');
  });

  test('a failed load offers Retry; saving is disabled offline', async () => {
    let fail = true;
    mockApi({ 'GET /restaurant': () => (fail ? apiError(500, 'INTERNAL') : { restaurant: RESTAURANT }) });
    show();
    expect(await findPageAlert()).toHaveTextContent(t('errors.INTERNAL'));
    fail = false;
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    await field(t('ops.settings.name'));
    expect(screen.getByRole('button', { name: t('common.save') })).toBeDisabled();
    expect(screen.getByText(t('offline.needsInternet'))).toBeInTheDocument();
    online.mockRestore();
  });
});
