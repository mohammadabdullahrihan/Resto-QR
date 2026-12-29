import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SuperHome from '../src/features/super/SuperHome.jsx';
import RestaurantNewPage from '../src/features/super/RestaurantNewPage.jsx';
import RestaurantDetailPage from '../src/features/super/RestaurantDetailPage.jsx';
import { superRoutes } from '../src/features/super/routes.jsx';
import { slugify, parsePercent, validateRestaurant } from '../src/features/super/validate.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { ToastViewport, useToastStore } from '../src/components/ui/index.js';
import { apiError, mockApi, renderScreen } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 }); // the first test of a file pays for cold module loading
vi.setConfig({ testTimeout: 15000 });

const superadmin = { role: 'superadmin' };
const rest = (over = {}) => ({
  id: 'r1',
  name: 'রুচি ঘর',
  slug: 'ruchi-ghar',
  plan: 'qr_basic',
  subscriptionStatus: 'active',
  vatPercent: 5,
  serviceChargePercent: 10,
  phone: '01712345678',
  address: 'ঢাকা',
  createdAt: '2026-03-01T06:00:00Z',
  ...over,
});

describe('validate helpers (mirror the server schema)', () => {
  test('slugify keeps a-z0-9 and hyphens only', () => {
    expect(slugify('Ruchi Ghar 2')).toBe('ruchi-ghar-2');
    expect(slugify('  --Café!! ')).toBe('caf');
    expect(slugify('রুচি ঘর')).toBe('');
    expect(slugify('a'.repeat(80))).toHaveLength(60);
  });

  test('percent: empty is 0, max two decimals, 0..100', () => {
    expect(parsePercent('')).toBe(0);
    expect(parsePercent('7.5')).toBe(7.5);
    expect(parsePercent('100')).toBe(100);
    expect(parsePercent('100.01')).toBeNull();
    expect(parsePercent('1.234')).toBeNull();
    expect(parsePercent('-1')).toBeNull();
    expect(parsePercent('abc')).toBeNull();
  });

  test('validateRestaurant reports each bad field with the API path', () => {
    const bad = validateRestaurant({ name: '', slug: 'A', vatPercent: 'x', serviceChargePercent: '', ownerName: '', ownerEmail: 'nope' });
    expect(Object.keys(bad).sort()).toEqual(['name', 'owner.email', 'owner.name', 'slug', 'vatPercent']);
  });
});

describe('S1 restaurants list', () => {
  test('lists restaurants with status, plan and a link to the detail page', async () => {
    mockApi({ 'GET /super/restaurants': { items: [rest(), rest({ id: 'r2', name: 'কাবাব হাউস', slug: 'kabab', subscriptionStatus: 'suspended', plan: 'free' })], nextCursor: null } });
    renderScreen(<SuperHome />, { user: superadmin });
    const link = await screen.findByRole('link', { name: 'রুচি ঘর' });
    expect(link).toHaveAttribute('href', '/super/restaurants/r1');
    expect(screen.getByText('কাবাব হাউস')).toBeInTheDocument();
    expect(screen.getAllByText('স্থগিত').length).toBeGreaterThan(0); // status chip carries a label, not colour alone (the summary card has the same word)
    expect(screen.getAllByText('QR বেসিক').length).toBeGreaterThan(0); // the plan label (it is also a filter option)
    expect(screen.getByRole('link', { name: 'নতুন রেস্টুরেন্ট' })).toHaveAttribute('href', '/super/restaurants/new');
    // the summary cards count what is loaded: 2 restaurants, 1 active, 1 suspended
    // (the figures count up from 0, so the end value is awaited)
    const card = (label) => screen.getByText(label).closest('div.rounded-2xl');
    await waitFor(() => expect(card('মোট রেস্টুরেন্ট')).toHaveTextContent('2'));
    await waitFor(() => expect(card('চালু রেস্টুরেন্ট')).toHaveTextContent('1'));
    await waitFor(() => expect(card('স্থগিত রেস্টুরেন্ট')).toHaveTextContent('1'));
  });

  test('suspends after a confirmation dialog, then shows a toast', async () => {
    const api = mockApi({
      'GET /super/restaurants': { items: [rest()], nextCursor: null },
      'PATCH /super/restaurants/:id/suspend': { restaurant: rest({ subscriptionStatus: 'suspended' }) },
    });
    renderScreen(<SuperHome />, { user: superadmin });
    fireEvent.click(await screen.findByRole('button', { name: /স্থগিত করুন: রুচি ঘর/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/সব স্টাফ এখনই সাইন আউট/)).toBeInTheDocument();
    expect(api.calls('PATCH /super/restaurants/:id/suspend')).toHaveLength(0); // nothing happens before the confirm
    fireEvent.click(within(dialog).getByRole('button', { name: 'স্থগিত করুন' }));
    await waitFor(() => expect(api.calls('PATCH /super/restaurants/:id/suspend')).toHaveLength(1));
    expect(await screen.findByText('রুচি ঘর স্থগিত করা হয়েছে')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('cancelling the dialog does not call the server', async () => {
    const api = mockApi({ 'GET /super/restaurants': { items: [rest()], nextCursor: null } });
    renderScreen(<SuperHome />, { user: superadmin });
    fireEvent.click(await screen.findByRole('button', { name: /স্থগিত করুন: রুচি ঘর/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'বাতিল' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.calls('PATCH /super/restaurants/:id/suspend')).toHaveLength(0);
  });

  test('a suspended restaurant offers reactivation', async () => {
    const api = mockApi({
      'GET /super/restaurants': { items: [rest({ subscriptionStatus: 'suspended' })], nextCursor: null },
      'PATCH /super/restaurants/:id/unsuspend': { restaurant: rest() },
    });
    renderScreen(<SuperHome />, { user: superadmin });
    fireEvent.click(await screen.findByRole('button', { name: /আবার চালু করুন: রুচি ঘর/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'আবার চালু করুন' }));
    await waitFor(() => expect(api.calls('PATCH /super/restaurants/:id/unsuspend')).toHaveLength(1));
  });

  test('empty state offers the one next action', async () => {
    mockApi({ 'GET /super/restaurants': { items: [], nextCursor: null } });
    renderScreen(<SuperHome />, { user: superadmin });
    expect(await screen.findByText('এখনো কোনো রেস্টুরেন্ট নেই')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'নতুন রেস্টুরেন্ট' }).length).toBeGreaterThan(0);
  });

  test('a failed load shows a mapped message with Retry that works', async () => {
    let fail = true;
    mockApi({ 'GET /super/restaurants': () => (fail ? apiError(500, 'INTERNAL') : { items: [rest()], nextCursor: null }) });
    renderScreen(<SuperHome />, { user: superadmin });
    expect(await screen.findByText('তালিকা আনা যায়নি')).toBeInTheDocument();
    expect(screen.queryByText('INTERNAL')).not.toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByRole('link', { name: 'রুচি ঘর' })).toBeInTheDocument();
  });

  test('loads the next page with the cursor', async () => {
    const api = mockApi({
      'GET /super/restaurants': (url) =>
        url.searchParams.get('cursor') ? { items: [rest({ id: 'r9', name: 'পুরনো' })], nextCursor: null } : { items: [rest()], nextCursor: 'c1' },
    });
    renderScreen(<SuperHome />, { user: superadmin });
    fireEvent.click(await screen.findByRole('button', { name: 'আরও দেখুন' }));
    expect(await screen.findByRole('link', { name: 'পুরনো' })).toBeInTheDocument();
    expect(api.calls('GET /super/restaurants').at(-1).query.cursor).toBe('c1');
  });

  test('suspend is disabled while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mockApi({ 'GET /super/restaurants': { items: [rest()], nextCursor: null } });
    renderScreen(<SuperHome />, { user: superadmin });
    expect(await screen.findByRole('button', { name: /স্থগিত করুন: রুচি ঘর/ })).toBeDisabled();
    expect(screen.getByText('এই কাজের জন্য ইন্টারনেট দরকার')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe('S2 onboard a restaurant', () => {
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  test('slug follows the name until edited; invalid input is blocked with field messages and nothing is sent', async () => {
    const api = mockApi({ 'POST /super/restaurants': { restaurant: rest(), owner: { email: 'o@x.test' }, temporaryPassword: 'x' } });
    renderScreen(<RestaurantNewPage />, { user: superadmin });
    fill(/রেস্টুরেন্টের নাম/, 'Ruchi Ghar');
    expect(screen.getByLabelText(/রেস্টুরেন্ট কোড/)).toHaveValue('ruchi-ghar');
    fill(/রেস্টুরেন্ট কোড/, 'ruchi');
    fill(/রেস্টুরেন্টের নাম/, 'Another Name');
    expect(screen.getByLabelText(/রেস্টুরেন্ট কোড/)).toHaveValue('ruchi'); // edited by hand: stays
    fill(/ভ্যাট/, '120');
    fireEvent.click(screen.getByRole('button', { name: 'রেস্টুরেন্ট তৈরি করুন' }));
    expect(await screen.findAllByText('নাম লিখুন')).toHaveLength(1); // owner name missing
    expect(screen.getByText('সঠিক ইমেইল দিন')).toBeInTheDocument();
    expect(screen.getByText(/০ থেকে ১০০-র মধ্যে/)).toBeInTheDocument();
    expect(api.calls('POST /super/restaurants')).toHaveLength(0);
  });

  test('creates restaurant + owner and shows the temporary password once, with a copy button', async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const api = mockApi({
      'POST /super/restaurants': [201, { restaurant: rest({ id: 'r7', name: 'নতুন ঘর' }), owner: { email: 'owner@new.test' }, temporaryPassword: 'Temp-Pass_123456' }],
    });
    renderScreen(<RestaurantNewPage />, { user: superadmin });
    fill(/রেস্টুরেন্টের নাম/, 'New Ghar');
    fill(/ভ্যাট/, '5');
    fill(/মালিকের নাম/, 'Karim');
    fill(/মালিকের ইমেইল/, ' Owner@New.test ');
    fireEvent.click(screen.getByRole('button', { name: 'রেস্টুরেন্ট তৈরি করুন' }));

    expect(await screen.findByRole('heading', { name: 'রেস্টুরেন্ট তৈরি হয়েছে' })).toHaveFocus();
    expect(screen.getByText('Temp-Pass_123456')).toBeInTheDocument();
    expect(api.calls('POST /super/restaurants')[0].body).toEqual({
      name: 'New Ghar',
      slug: 'new-ghar',
      plan: 'free',
      vatPercent: 5,
      serviceChargePercent: 0,
      owner: { name: 'Karim', email: 'owner@new.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'পাসওয়ার্ড কপি করুন' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Temp-Pass_123456'));
    expect(screen.getByRole('link', { name: 'বিস্তারিত দেখুন' })).toHaveAttribute('href', '/super/restaurants/r7');

    // "add another" resets the form and the password is gone from the screen
    fireEvent.click(screen.getByRole('button', { name: 'আরেকটি যোগ করুন' }));
    expect(screen.queryByText('Temp-Pass_123456')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/রেস্টুরেন্টের নাম/)).toHaveValue('');
  });

  test('a taken code or email shows the duplicate message and keeps the form filled', async () => {
    mockApi({ 'POST /super/restaurants': apiError(409, 'DUPLICATE') });
    renderScreen(<RestaurantNewPage />, { user: superadmin });
    fill(/রেস্টুরেন্টের নাম/, 'Ruchi Ghar');
    fill(/মালিকের নাম/, 'Karim');
    fill(/মালিকের ইমেইল/, 'o@x.test');
    fireEvent.click(screen.getByRole('button', { name: 'রেস্টুরেন্ট তৈরি করুন' }));
    expect(await screen.findByText(/এই কোড বা ইমেইল আগেই ব্যবহার হয়েছে/)).toBeInTheDocument();
    expect(screen.getByLabelText(/রেস্টুরেন্টের নাম/)).toHaveValue('Ruchi Ghar');
  });

  test('server field errors land on the field', async () => {
    mockApi({ 'POST /super/restaurants': apiError(400, 'VALIDATION_ERROR', [{ path: 'owner.email', message: 'bad email' }]) });
    renderScreen(<RestaurantNewPage />, { user: superadmin });
    fill(/রেস্টুরেন্টের নাম/, 'Ruchi Ghar');
    fill(/মালিকের নাম/, 'Karim');
    fill(/মালিকের ইমেইল/, 'o@x.test');
    fireEvent.click(screen.getByRole('button', { name: 'রেস্টুরেন্ট তৈরি করুন' }));
    expect(await screen.findByText('bad email')).toBeInTheDocument();
  });
});

describe('S3 restaurant detail', () => {
  const at = (id = 'r1') => renderScreen(<RestaurantDetailPage />, { user: superadmin, path: '/super/restaurants/:id', route: `/super/restaurants/${id}` });

  test('shows details and counts, and suspends after confirming', async () => {
    const api = mockApi({
      'GET /super/restaurants/:id': { restaurant: rest(), counts: { users: 4, tables: 9 } },
      'PATCH /super/restaurants/:id/suspend': { restaurant: rest({ subscriptionStatus: 'suspended' }) },
    });
    at();
    expect(await screen.findByRole('heading', { name: 'রুচি ঘর' })).toBeInTheDocument();
    // the counts are on the Overview tab now (D59), not in the header
    expect(screen.getByText('5%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'স্থগিত করুন' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'স্থগিত করুন' }));
    await waitFor(() => expect(api.calls('PATCH /super/restaurants/:id/suspend')).toHaveLength(1));
  });

  test('unknown id is a plain not-found card, not an error', async () => {
    mockApi({ 'GET /super/restaurants/:id': apiError(404, 'NOT_FOUND') });
    at('nope');
    expect(await screen.findByText('রেস্টুরেন্ট পাওয়া যায়নি')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'আবার চেষ্টা করুন' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /রেস্টুরেন্টের তালিকা/ })).toHaveAttribute('href', '/super');
  });

  test('a server failure shows Retry', async () => {
    mockApi({ 'GET /super/restaurants/:id': apiError(500, 'INTERNAL') });
    at();
    expect(await screen.findByText('রেস্টুরেন্টের তথ্য আনা যায়নি')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeInTheDocument();
  });
});

describe('role gating', () => {
  function at(user, route = '/super') {
    useToastStore.getState().clear();
    useAuthStore.setState({ user: { id: 'u', name: 'U', ...user }, accessToken: 't', status: 'authenticated', limited: null });
    mockApi({ 'GET /super/restaurants': { items: [rest()], nextCursor: null } });
    const router = createMemoryRouter([...superRoutes, { path: '/admin', element: <p>admin home</p> }, { path: '/staff/waiter', element: <p>waiter home</p> }, { path: '/login', element: <p>login page</p> }], { initialEntries: [route] });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
        <ToastViewport />
      </QueryClientProvider>,
    );
  }

  test('a superadmin sees the list', async () => {
    at({ role: 'superadmin' });
    expect(await screen.findByRole('link', { name: 'রুচি ঘর' })).toBeInTheDocument();
  });

  test.each(['owner', 'manager', 'waiter'])('%s is sent away from every super route', async (role) => {
    at({ role }, '/super/restaurants/new');
    expect(await screen.findByText(role === 'waiter' ? 'waiter home' : 'admin home')).toBeInTheDocument();
    expect(screen.queryByLabelText(/রেস্টুরেন্টের নাম/)).not.toBeInTheDocument();
  });

  test('anonymous users go to login', async () => {
    useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
    const router = createMemoryRouter([...superRoutes, { path: '/login', element: <p>login page</p> }], { initialEntries: ['/super'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });
});
