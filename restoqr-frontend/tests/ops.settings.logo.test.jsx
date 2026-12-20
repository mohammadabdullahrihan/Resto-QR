import { configure, fireEvent, screen, waitFor } from '@testing-library/react';
import compress from 'browser-image-compression';
import i18n from '../src/i18n/index.js';
import SettingsPage from '../src/features/admin/ops/SettingsPage.jsx';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';

vi.mock('browser-image-compression', () => ({ default: vi.fn(async (file) => file) }));

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

const LOGO = { publicId: 'restoqr/r1/logo/old', url: 'https://res.cloudinary.com/demo/image/upload/v1/restoqr/r1/logo/old.png', width: 300, height: 100 };
const RESTAURANT = {
  id: 'r1', name: 'ডেমো রেস্টুরেন্ট', slug: 'demo', logo: null, vatPercent: 5, serviceChargePercent: 10, ordersEnabled: true,
  phone: '01700000000', address: 'ঢাকা', timezone: 'Asia/Dhaka', settings: { requireWaiterConfirm: true, ordersEnabled: true }, plan: 'free', subscriptionStatus: 'active',
};
const SIGN = { timestamp: 1, signature: 'sig', apiKey: 'key', cloudName: 'demo', folder: 'restoqr/r1/logo', uploadPreset: 'restoqr_signed' };
const UPLOADED = { public_id: 'restoqr/r1/logo/new', secure_url: 'https://res.cloudinary.com/demo/image/upload/v7/restoqr/r1/logo/new.png', width: 512, height: 256, version: 7 };

// A controllable stand-in for the browser's XMLHttpRequest (progress + completion).
class FakeXhr {
  static last = null;
  static plan = { status: 200, body: UPLOADED };
  upload = {};
  open(method, url) { this.method = method; this.url = url; }
  send(form) {
    this.form = form;
    FakeXhr.last = this;
    setTimeout(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
      if (FakeXhr.plan === 'network') return this.onerror();
      this.status = FakeXhr.plan.status;
      this.responseText = JSON.stringify(FakeXhr.plan.body);
      this.onload();
    }, 0);
  }
  abort() { this.onabort?.(); }
}

beforeEach(() => {
  stored = RESTAURANT;
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  FakeXhr.last = null;
  FakeXhr.plan = { status: 200, body: UPLOADED };
  compress.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

const show = () => renderScreen(<SettingsPage />, { user: { role: 'owner' } });
const pick = (file) => fireEvent.change(screen.getByTestId('image-input'), { target: { files: [file] } });
const photo = (o = {}) => new File(['x'.repeat(100)], 'logo.png', { type: 'image/png', ...o });
// A tiny server: PATCH stores the logo, GET (the refetch after a save) returns what was stored.
let stored;
const patchEcho = (_u, _i, body) => ({ restaurant: (stored = { ...stored, logo: body.logo }) });
const getStored = () => ({ restaurant: stored });

describe('Restaurant logo (A9)', () => {
  test('shrinks to 512 px, signs the logo folder, uploads, then saves only the four logo fields', async () => {
    const fetch = mockApi({ 'GET /restaurant': getStored, 'POST /uploads/sign': SIGN, 'PATCH /restaurant': patchEcho });
    show();
    await screen.findByRole('group', { name: t('ops.settings.logo.label') });
    expect(screen.getByRole('button', { name: t('ops.settings.logo.choose') })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t('ops.settings.logo.remove') })).not.toBeInTheDocument();

    const file = photo();
    pick(file);
    await screen.findByText(/আপলোড হচ্ছে/);

    await waitFor(() => expect(fetch.calls('PATCH /restaurant')).toHaveLength(1));
    expect(compress).toHaveBeenCalledWith(file, expect.objectContaining({ maxWidthOrHeight: 512 }));
    expect(fetch.calls('POST /uploads/sign')[0].body).toEqual({ kind: 'logo' });
    expect(FakeXhr.last.url).toBe('https://api.cloudinary.com/v1_1/demo/image/upload');
    expect(Object.fromEntries(FakeXhr.last.form.entries())).toMatchObject({ api_key: 'key', signature: 'sig', folder: 'restoqr/r1/logo' });
    // `version` is Cloudinary's, not part of the restaurant's logo shape (the API is strict about extra keys)
    expect(fetch.calls('PATCH /restaurant')[0].body).toEqual({
      logo: { publicId: 'restoqr/r1/logo/new', url: UPLOADED.secure_url, width: 512, height: 256 },
    });

    expect(await screen.findByText(t('ops.settings.logo.saved'))).toBeInTheDocument();
    const img = await screen.findByAltText(t('ops.settings.logo.previewAlt'));
    expect(img.getAttribute('src')).toContain('/restoqr/r1/logo/new.png');
    expect(screen.getByRole('button', { name: t('ops.settings.logo.replace') })).toBeInTheDocument();
  });

  test('shows the current logo whole (not cropped) and Remove sends logo: null', async () => {
    stored = { ...RESTAURANT, logo: LOGO };
    const fetch = mockApi({ 'GET /restaurant': getStored, 'PATCH /restaurant': patchEcho });
    show();
    const img = await screen.findByAltText(t('ops.settings.logo.previewAlt'));
    expect(img.getAttribute('src')).toContain('c_fit');
    expect(img.getAttribute('src')).not.toContain('c_fill');

    fireEvent.click(screen.getByRole('button', { name: t('ops.settings.logo.remove') }));
    await waitFor(() => expect(fetch.calls('PATCH /restaurant')).toHaveLength(1));
    expect(fetch.calls('PATCH /restaurant')[0].body).toEqual({ logo: null });
    expect(await screen.findByText(t('ops.settings.logo.removed'))).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByAltText(t('ops.settings.logo.previewAlt'))).not.toBeInTheDocument());
  });

  test('the form Save button never carries the logo', async () => {
    const fetch = mockApi({ 'GET /restaurant': { restaurant: { ...RESTAURANT, logo: LOGO } }, 'PATCH /restaurant': patchEcho });
    show();
    fireEvent.change(await screen.findByLabelText(t('ops.settings.phone')), { target: { value: '01800000000' } });
    fireEvent.click(screen.getByRole('button', { name: t('common.save') }));
    await waitFor(() => expect(fetch.calls('PATCH /restaurant')).toHaveLength(1));
    expect(fetch.calls('PATCH /restaurant')[0].body).toEqual({ phone: '01800000000' });
  });

  test('a wrong file type is refused without any request', async () => {
    const fetch = mockApi({ 'GET /restaurant': { restaurant: RESTAURANT }, 'POST /uploads/sign': SIGN });
    show();
    await screen.findByRole('group', { name: t('ops.settings.logo.label') });
    pick(photo({ type: 'image/gif' }));
    expect(await screen.findByText(t('ops.settings.logo.errors.TYPE'))).toBeInTheDocument();
    expect(fetch.calls('POST /uploads/sign')).toHaveLength(0);
  });

  test('a Cloudinary failure shows an error and Retry uploads the same file again', async () => {
    const fetch = mockApi({ 'GET /restaurant': getStored, 'POST /uploads/sign': SIGN, 'PATCH /restaurant': patchEcho });
    show();
    await screen.findByRole('group', { name: t('ops.settings.logo.label') });
    FakeXhr.plan = { status: 400, body: { error: { message: 'bad' } } };
    pick(photo());
    expect(await screen.findByText(t('ops.settings.logo.errors.CLOUD'))).toBeInTheDocument();
    expect(fetch.calls('PATCH /restaurant')).toHaveLength(0);

    FakeXhr.plan = { status: 200, body: UPLOADED };
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    await waitFor(() => expect(fetch.calls('PATCH /restaurant')).toHaveLength(1));
    expect(screen.queryByText(t('ops.settings.logo.errors.CLOUD'))).not.toBeInTheDocument();
  });

  test('a network failure during upload is reported', async () => {
    mockApi({ 'GET /restaurant': { restaurant: RESTAURANT }, 'POST /uploads/sign': SIGN });
    show();
    await screen.findByRole('group', { name: t('ops.settings.logo.label') });
    FakeXhr.plan = 'network';
    pick(photo());
    expect(await screen.findByText(t('ops.settings.logo.errors.NETWORK'))).toBeInTheDocument();
  });

  test('if saving fails after the upload, the error is mapped and Retry saves the same image', async () => {
    let fail = true;
    const fetch = mockApi({
      'GET /restaurant': { restaurant: RESTAURANT },
      'POST /uploads/sign': SIGN,
      'PATCH /restaurant': (u, i, body) => (fail ? apiError(500, 'INTERNAL') : patchEcho(u, i, body)),
    });
    show();
    await screen.findByRole('group', { name: t('ops.settings.logo.label') });
    pick(photo());
    expect(await screen.findByText(t('errors.INTERNAL'))).toBeInTheDocument();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    await waitFor(() => expect(fetch.calls('PATCH /restaurant')).toHaveLength(2));
    expect(fetch.calls('PATCH /restaurant')[1].body).toEqual(fetch.calls('PATCH /restaurant')[0].body);
    expect(fetch.calls('POST /uploads/sign')).toHaveLength(1); // not uploaded twice
    expect(await screen.findByText(t('ops.settings.logo.saved'))).toBeInTheDocument();
  });

  test('uploads not configured: the picker is replaced by a note and nothing is saved', async () => {
    const fetch = mockApi({ 'GET /restaurant': { restaurant: RESTAURANT }, 'POST /uploads/sign': apiError(503, 'UPLOADS_NOT_CONFIGURED') });
    show();
    await screen.findByRole('group', { name: t('ops.settings.logo.label') });
    pick(photo());
    expect(await screen.findByText(t('errors.UPLOADS_NOT_CONFIGURED'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t('ops.settings.logo.choose') })).not.toBeInTheDocument();
    expect(fetch.calls('PATCH /restaurant')).toHaveLength(0);
  });

  test('offline: choosing and removing are disabled', async () => {
    mockApi({ 'GET /restaurant': { restaurant: { ...RESTAURANT, logo: LOGO } } });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    expect(await screen.findByRole('button', { name: t('ops.settings.logo.replace') })).toBeDisabled();
    expect(screen.getByRole('button', { name: t('ops.settings.logo.remove') })).toBeDisabled();
    online.mockRestore();
  });
});
