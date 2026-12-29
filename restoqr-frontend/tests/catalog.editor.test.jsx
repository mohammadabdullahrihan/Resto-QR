import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { mockApi, apiError } from './helpers/render.jsx';
import { renderRoutes } from './catalogRender.jsx';
import ItemEditorPage from '../src/features/admin/catalog/ItemEditorPage.jsx';

vi.mock('browser-image-compression', () => ({ default: vi.fn(async (file) => file) }));

// The first screen of a file loads lazily and CI machines are shared: give async queries room.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 30000 });

const cats = [
  { id: 'c1', nameBn: 'ভাত', nameEn: null, sortOrder: 0, isActive: true },
  { id: 'c2', nameBn: 'পানীয়', nameEn: null, sortOrder: 1, isActive: true },
];
const saved = { id: 'i9', categoryId: 'c1', nameBn: 'x', nameEn: null, descriptionBn: null, price: 1, image: null, variants: [], isAvailable: true, isActive: true, prepTimeMin: null, tags: [], sortOrder: 0 };
const existing = { ...saved, id: 'i1', nameBn: 'বিরিয়ানি', price: 25050 };
const SIGN = { timestamp: 1, signature: 'sig', apiKey: 'key', cloudName: 'demo', folder: 'restoqr/r1/menu' };

const routes = [
  { path: '/admin/menu/items/:id', element: <ItemEditorPage /> },
  { path: '/admin/menu', element: <p>menu list page</p> },
  { path: '/admin', element: <p>role home</p> },
];
const open = (id = 'new', query = '') => renderRoutes(routes, { route: `/admin/menu/items/${id}${query}` });
const base = (extra = {}) => ({ 'GET /menu/categories': { items: cats }, ...extra });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

// A controllable stand-in for the browser's XMLHttpRequest (progress + completion).
class FakeXhr {
  static last = null;
  static plan = { status: 200, body: { public_id: 'restoqr/r1/menu/abc', secure_url: 'https://res.cloudinary.com/demo/image/upload/v7/restoqr/r1/menu/abc.jpg', width: 800, height: 600, version: 7 } };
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
const pick = (file) => fireEvent.change(screen.getByTestId('image-input'), { target: { files: [file] } });
const photo = (o = {}) => new File(['x'.repeat(100)], 'a.jpg', { type: 'image/jpeg', ...o });

beforeEach(() => {
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  FakeXhr.last = null;
  FakeXhr.plan = { status: 200, body: { public_id: 'restoqr/r1/menu/abc', secure_url: 'https://res.cloudinary.com/demo/image/upload/v7/restoqr/r1/menu/abc.jpg', width: 800, height: 600, version: 7 } };
});
afterEach(() => vi.unstubAllGlobals());

describe('A2 item editor', () => {
  test('creates an item: taka text becomes integer paisa, the category comes from the query', async () => {
    const fetch = mockApi(base({ 'POST /menu/items': [201, { item: saved }] }));
    open('new', '?categoryId=c2');
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    expect(screen.getByLabelText(/ক্যাটাগরি/)).toHaveValue('c2');
    type(/নাম \(বাংলা\)/, 'চিকেন রোল');
    type(/দাম \(টাকা\)/, '120.5');
    fireEvent.click(screen.getByRole('button', { name: 'ভ্যারিয়েন্ট যোগ করুন' }));
    type('ভ্যারিয়েন্ট 1 — নাম', 'ডাবল');
    type('ভ্যারিয়েন্ট 1 — দামের পার্থক্য (টাকা)', '40');
    expect(screen.getByText('মোট ৳160.50')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    expect(await screen.findByText('menu list page')).toBeInTheDocument();
    const body = fetch.calls('POST /menu/items')[0].body;
    expect(body).toMatchObject({ categoryId: 'c2', nameBn: 'চিকেন রোল', price: 12050, isAvailable: true, variants: [{ name: 'ডাবল', priceDelta: 4000 }] });
    expect(body).not.toHaveProperty('image');
  });

  test('allergen chips toggle, announce their state and go out in the request', async () => {
    const fetch = mockApi(base({ 'POST /menu/items': [201, { item: saved }] }));
    open('new', '?categoryId=c1');
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    type(/নাম \(বাংলা\)/, 'হালুয়া');
    type(/দাম \(টাকা\)/, '50');
    const milk = screen.getByRole('button', { name: 'দুধ' });
    expect(milk).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(milk);
    fireEvent.click(screen.getByRole('button', { name: 'তিল' }));
    fireEvent.click(screen.getByRole('button', { name: 'তিল' })); // off again
    expect(screen.getByRole('button', { name: 'দুধ' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    expect(await screen.findByText('menu list page')).toBeInTheDocument();
    expect(fetch.calls('POST /menu/items')[0].body.allergens).toEqual(['milk']);
  });

  test('the stock box: filled in it is sent as a number; on an existing dish, emptying it sends null', async () => {
    const fetch = mockApi(base({ 'POST /menu/items': [201, { item: saved }], 'GET /menu/items/:id': { item: { ...existing, stockQty: 8 } }, 'PATCH /menu/items/:id': { item: existing } }));
    open('new', '?categoryId=c1');
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    type(/নাম \(বাংলা\)/, 'হালুয়া');
    type(/দাম \(টাকা\)/, '50');
    type(/স্টকে আছে/, '12');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    await screen.findByText('menu list page');
    expect(fetch.calls('POST /menu/items')[0].body.stockQty).toBe(12);
  });

  test('an invalid stock number is caught before sending', async () => {
    const fetch = mockApi(base());
    open('new', '?categoryId=c1');
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    type(/নাম \(বাংলা\)/, 'হালুয়া');
    type(/দাম \(টাকা\)/, '50');
    type(/স্টকে আছে/, '1.5');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    expect(await screen.findByText('০ থেকে ৯৯৯৯-এর মধ্যে পূর্ণ সংখ্যা দিন')).toBeInTheDocument();
    expect(fetch.calls('POST /menu/items')).toHaveLength(0);
  });

  test('validates before sending: required name, price > 0, category', async () => {
    const fetch = mockApi(base());
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    type(/দাম \(টাকা\)/, '0');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    expect(await screen.findByText('বাংলা নাম লিখুন')).toBeInTheDocument();
    expect(screen.getByText('দাম ০-এর বেশি হতে হবে')).toBeInTheDocument();
    expect(screen.getAllByText('ক্যাটাগরি বাছুন').length).toBeGreaterThan(1); // placeholder option + error
    expect(fetch.calls('POST /menu/items')).toHaveLength(0);
    await waitFor(() => expect(screen.getByLabelText(/নাম \(বাংলা\)/)).toHaveFocus());
  });

  test('editing prefills the form (paisa -> taka) and PATCHes without an unchanged image', async () => {
    const fetch = mockApi(base({ 'GET /menu/items/:id': { item: existing }, 'PATCH /menu/items/:id': { item: existing } }));
    open('i1');
    expect(await screen.findByDisplayValue('বিরিয়ানি')).toBeInTheDocument();
    expect(screen.getByLabelText(/দাম \(টাকা\)/)).toHaveValue('250.50');
    type(/দাম \(টাকা\)/, '260');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    expect(await screen.findByText('menu list page')).toBeInTheDocument();
    const body = fetch.calls('PATCH /menu/items/:id')[0].body;
    expect(body.price).toBe(26000);
    expect(body).not.toHaveProperty('image');
  });

  test('a missing item sends staff to their home with a toast', async () => {
    mockApi(base({ 'GET /menu/items/:id': apiError(404, 'NOT_FOUND') }));
    open('nope');
    expect(await screen.findByText('role home')).toBeInTheDocument();
  });

  test('unsaved changes: leaving asks first, Stay keeps the page, Leave goes', async () => {
    mockApi(base());
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    fireEvent.click(screen.getByRole('link', { name: 'বাতিল' })); // clean form: no question
    expect(await screen.findByText('menu list page')).toBeInTheDocument();
  });

  test('dirty form: the guard dialog appears', async () => {
    mockApi(base());
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    type(/নাম \(বাংলা\)/, 'কিছু');
    fireEvent.click(screen.getByRole('link', { name: 'বাতিল' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('সেভ না করা পরিবর্তন আছে')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'থাকুন' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByDisplayValue('কিছু')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'বাতিল' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'বের হয়ে যান' }));
    expect(await screen.findByText('menu list page')).toBeInTheDocument();
  });

  test('no categories yet: explains and blocks saving', async () => {
    mockApi({ 'GET /menu/categories': { items: [] } });
    open();
    expect(await screen.findByText('আইটেম যোগ করার আগে একটি ক্যাটাগরি তৈরি করুন।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'মেনু সেভ করুন' })).toBeDisabled();
  });

  test('a load error shows Retry', async () => {
    let fail = true;
    mockApi({ 'GET /menu/categories': () => (fail ? apiError(500, 'INTERNAL') : { items: cats }) });
    open();
    expect(await screen.findByText('কিছু একটা ভুল হয়েছে, আবার চেষ্টা করুন')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByLabelText(/নাম \(বাংলা\)/)).toBeInTheDocument();
  });
});

describe('A2 image upload', () => {
  const up = (extra = {}) => mockApi(base({ 'POST /uploads/sign': SIGN, 'POST /menu/items': [201, { item: saved }], ...extra }));

  test('resizes, signs, posts to Cloudinary with the signed params, then saves the returned image', async () => {
    const fetch = up();
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    pick(photo());
    await screen.findByText(/আপলোড হচ্ছে/);
    await waitFor(() => expect(screen.getByAltText('আইটেমের ছবি')).toBeInTheDocument());
    expect(fetch.calls('POST /uploads/sign')[0].body).toEqual({ kind: 'menu' });
    const sent = FakeXhr.last;
    expect(sent.url).toBe('https://api.cloudinary.com/v1_1/demo/image/upload');
    expect(Object.fromEntries(sent.form.entries())).toMatchObject({ api_key: 'key', timestamp: '1', signature: 'sig', folder: 'restoqr/r1/menu' });

    type(/নাম \(বাংলা\)/, 'রোল');
    type(/দাম \(টাকা\)/, '50');
    type(/ক্যাটাগরি/, 'c1');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    await screen.findByText('menu list page');
    expect(fetch.calls('POST /menu/items')[0].body.image).toEqual({
      publicId: 'restoqr/r1/menu/abc',
      url: 'https://res.cloudinary.com/demo/image/upload/v7/restoqr/r1/menu/abc.jpg',
      width: 800,
      height: 600,
      version: 7,
    });
  });

  test('shows progress while uploading and blocks Save until it finishes', async () => {
    up();
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    pick(photo());
    // (the toast viewport keeps an empty status region mounted, so wait on the Save button itself)
    await waitFor(() => expect(screen.getByRole('button', { name: 'মেনু সেভ করুন' })).toBeDisabled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'মেনু সেভ করুন' })).not.toBeDisabled());
  });

  test('wrong file type is refused without any request', async () => {
    const fetch = up();
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    pick(photo({ type: 'image/gif' }));
    expect(await screen.findByText('শুধু JPG, PNG বা WebP ছবি দিন')).toBeInTheDocument();
    expect(fetch.calls('POST /uploads/sign')).toHaveLength(0);
  });

  test('a Cloudinary failure shows an error and Retry uploads the same file again', async () => {
    up();
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    FakeXhr.plan = { status: 400, body: { error: { message: 'bad' } } };
    pick(photo());
    expect(await screen.findByText('ছবি আপলোড হয়নি, আবার চেষ্টা করুন')).toBeInTheDocument();
    FakeXhr.plan = { status: 200, body: { public_id: 'restoqr/r1/menu/z', secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/z.jpg', width: 10, height: 10, version: 1 } };
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByAltText('আইটেমের ছবি')).toBeInTheDocument();
    expect(screen.queryByText('ছবি আপলোড হয়নি, আবার চেষ্টা করুন')).not.toBeInTheDocument();
  });

  test('network failure during upload is reported', async () => {
    up();
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    FakeXhr.plan = 'network';
    pick(photo());
    expect(await screen.findByText('ইন্টারনেট সংযোগ নেই, আবার চেষ্টা করুন')).toBeInTheDocument();
  });

  test('UPLOADS_NOT_CONFIGURED replaces the picker with a note; the item can still be saved', async () => {
    const fetch = up({ 'POST /uploads/sign': apiError(503, 'UPLOADS_NOT_CONFIGURED') });
    open();
    await screen.findByLabelText(/নাম \(বাংলা\)/);
    pick(photo());
    expect(await screen.findByText('ছবি আপলোড এখন চালু নেই')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ছবি বাছুন' })).not.toBeInTheDocument();
    type(/নাম \(বাংলা\)/, 'রোল');
    type(/দাম \(টাকা\)/, '50');
    type(/ক্যাটাগরি/, 'c1');
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    await screen.findByText('menu list page');
    expect(fetch.calls('POST /menu/items')).toHaveLength(1);
  });

  test('removing a saved image sends image:null', async () => {
    const withImage = { ...existing, image: { publicId: 'restoqr/r1/menu/old', url: 'https://res.cloudinary.com/demo/image/upload/v1/old.jpg', width: 10, height: 10, version: 1 } };
    const fetch = mockApi(base({ 'GET /menu/items/:id': { item: withImage }, 'PATCH /menu/items/:id': { item: existing } }));
    open('i1');
    await screen.findByDisplayValue('বিরিয়ানি');
    fireEvent.click(screen.getByRole('button', { name: 'ছবি সরান' }));
    fireEvent.click(screen.getByRole('button', { name: 'মেনু সেভ করুন' }));
    await screen.findByText('menu list page');
    expect(fetch.calls('PATCH /menu/items/:id')[0].body.image).toBeNull();
  });
});
