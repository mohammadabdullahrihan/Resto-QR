import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Suspense } from 'react';
import LoginPage from '../src/features/auth/LoginPage.jsx';
import ChangePasswordPage from '../src/features/auth/ChangePasswordPage.jsx';
import TwoFactorPage from '../src/features/auth/TwoFactorPage.jsx';
import { authRoutes } from '../src/features/auth/routes.jsx';
import { validatePasswords } from '../src/features/auth/passwordRules.js';
import RequireRole from '../src/features/auth/RequireRole.jsx';
import { login, verifyTwoFactor } from '../src/lib/auth.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { apiError, mockApi, renderScreen } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 }); // the first test of a file pays for cold module loading
vi.setConfig({ testTimeout: 15000 });

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,QR') } }));

const SESSION = (user) => ({ accessToken: 'access-1', user: { id: 'u1', name: 'Root', email: 'root@x.test', restaurantId: null, isActive: true, mustChangePassword: false, ...user } });
const superUser = SESSION({ role: 'superadmin' });
const signedOut = () => useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
beforeEach(signedOut);
afterEach(() => vi.restoreAllMocks());

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('lib/auth: two-factor login contract', () => {
  test('login resolves to the challenge and opens no session when a second factor is owed', async () => {
    mockApi({ 'POST /auth/login': { twoFactorRequired: true, challengeToken: 'c'.repeat(30) } });
    await expect(login('root@x.test', 'pw')).resolves.toEqual({ twoFactorRequired: true, challengeToken: 'c'.repeat(30) });
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  test('a normal login still resolves to the user and stores the session', async () => {
    mockApi({ 'POST /auth/login': SESSION({ role: 'owner' }) });
    const user = await login('o@x.test', 'pw');
    expect(user.role).toBe('owner');
    expect(useAuthStore.getState().accessToken).toBe('access-1');
  });

  test('verifyTwoFactor posts the challenge and code and stores the session', async () => {
    const api = mockApi({ 'POST /auth/2fa/verify': superUser });
    await verifyTwoFactor('chal', '123456');
    expect(api.calls('POST /auth/2fa/verify')[0].body).toEqual({ challengeToken: 'chal', code: '123456' });
    expect(useAuthStore.getState().user.role).toBe('superadmin');
  });
});

describe('login screen', () => {
  test('the brand panel carries an order-card picture that assistive tech skips', async () => {
    renderScreen(<LoginPage />, { path: '/login', route: '/login' });
    expect(await screen.findByRole('heading', { level: 1, name: 'সাইন ইন' })).toBeInTheDocument();
    const art = screen.getByText('অর্ডার #24').closest('[aria-hidden="true"]');
    expect(art).not.toBeNull();
    expect(art.querySelectorAll('img').length).toBeGreaterThanOrEqual(3); // round dish photos, all decorative
    expect([...art.querySelectorAll('img')].every((i) => i.getAttribute('alt') === '')).toBe(true);
  });

  test('email and PIN are two tabs; each form keeps its panel id and its hint; the brand panel states real product facts', async () => {
    const { container } = renderScreen(<LoginPage />, { path: '/login', route: '/login' });
    expect(await screen.findByRole('heading', { level: 1, name: 'সাইন ইন' })).toBeInTheDocument();
    expect(container.querySelector('form#panel-email')).toBeTruthy();
    expect(screen.getByText(/ইমেইল ও পাসওয়ার্ড দিয়ে ঢোকেন/)).toBeInTheDocument();
    expect(screen.getByText(/ওয়েটার কনফার্ম না করা পর্যন্ত QR-এর অর্ডার রান্নাঘরে যায় না/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'পিন দিয়ে' }));
    expect(container.querySelector('form#panel-pin')).toBeTruthy();
    expect(container.querySelector('form#panel-email')).toBeNull();
    expect(screen.getByLabelText('রেস্টুরেন্ট কোড')).toBeInTheDocument();
    expect(screen.getByText(/রেস্টুরেন্ট কোড ও পিন দিয়ে ঢোকেন/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'হোমে ফিরুন' })).toHaveAttribute('href', '/');
  });
});

describe('login with two-factor', () => {
  const toCodeStep = async (api) => {
    renderScreen(<LoginPage />, { path: '/login', route: '/login' });
    type('ইমেইল', 'root@x.test');
    type('পাসওয়ার্ড', 'secret-password');
    fireEvent.click(screen.getByRole('button', { name: 'প্রবেশ করুন' }));
    await screen.findByRole('heading', { name: 'টু-ফ্যাক্টর যাচাই' });
    return api;
  };
  const challenge = { twoFactorRequired: true, challengeToken: 'c'.repeat(30) };

  test('after the password, asks for the 6-digit code and signs in with it', async () => {
    const api = mockApi({ 'POST /auth/login': challenge, 'POST /auth/2fa/verify': superUser });
    await toCodeStep(api);
    expect(useAuthStore.getState().accessToken).toBeNull();
    const input = screen.getByLabelText('৬ সংখ্যার কোড');
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    fireEvent.change(input, { target: { value: '123 456' } });
    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    await waitFor(() => expect(api.calls('POST /auth/2fa/verify')).toHaveLength(1));
    expect(api.calls('POST /auth/2fa/verify')[0].body).toEqual({ challengeToken: 'c'.repeat(30), code: '123456' });
    await waitFor(() => expect(useAuthStore.getState().user?.role).toBe('superadmin'));
  });

  test('a code of the wrong shape is rejected locally, a wrong code shows the mapped message and clears the field', async () => {
    const api = mockApi({ 'POST /auth/login': challenge, 'POST /auth/2fa/verify': apiError(401, 'TWO_FACTOR_INVALID') });
    await toCodeStep(api);
    fireEvent.change(screen.getByLabelText('৬ সংখ্যার কোড'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    expect(await screen.findByText('৬ সংখ্যার কোড দিন')).toBeInTheDocument();
    expect(api.calls('POST /auth/2fa/verify')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('৬ সংখ্যার কোড'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    expect(await screen.findByText('কোডটি সঠিক নয়')).toBeInTheDocument();
    expect(screen.getByLabelText('৬ সংখ্যার কোড')).toHaveValue('');
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  test('a recovery code can be used instead', async () => {
    const api = mockApi({ 'POST /auth/login': challenge, 'POST /auth/2fa/verify': superUser });
    await toCodeStep(api);
    fireEvent.click(screen.getByRole('button', { name: 'রিকভারি কোড ব্যবহার করুন' }));
    fireEvent.click(screen.getByRole('button', { name: 'অথেনটিকেটর কোড ব্যবহার করুন' })); // and back again
    expect(screen.getByLabelText('৬ সংখ্যার কোড')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'রিকভারি কোড ব্যবহার করুন' }));
    fireEvent.change(screen.getByLabelText('রিকভারি কোড'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    expect(await screen.findByText('১৬ অক্ষরের রিকভারি কোড দিন')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('রিকভারি কোড'), { target: { value: '1a2b-3c4d-5e6f-7a8b' } });
    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    await waitFor(() => expect(api.calls('POST /auth/2fa/verify')).toHaveLength(1));
    expect(api.calls('POST /auth/2fa/verify')[0].body.code).toBe('1a2b-3c4d-5e6f-7a8b');
  });

  test('an expired challenge returns to the password form with the reason', async () => {
    const api = mockApi({ 'POST /auth/login': challenge, 'POST /auth/2fa/verify': apiError(401, 'CHALLENGE_INVALID') });
    await toCodeStep(api);
    fireEvent.change(screen.getByLabelText('৬ সংখ্যার কোড'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    expect(await screen.findByText('সময় শেষ, আবার পাসওয়ার্ড দিয়ে শুরু করুন')).toBeInTheDocument();
    expect(screen.getByLabelText('পাসওয়ার্ড')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'প্রবেশ করুন' })).toBeInTheDocument();
  });

  test('"back to the password step" leaves no session behind', async () => {
    const api = mockApi({ 'POST /auth/login': challenge });
    await toCodeStep(api);
    fireEvent.click(screen.getByRole('button', { name: 'পাসওয়ার্ড পাতায় ফিরুন' }));
    expect(screen.getByRole('button', { name: 'প্রবেশ করুন' })).toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});

describe('forced password change', () => {
  test('validatePasswords mirrors the server rules (10+ chars, <= 72 bytes, differs, matches)', () => {
    expect(validatePasswords({ current: 'old-password-1', next: 'short', confirm: 'short' })).toEqual({ next: 'auth.changePassword.tooShort' });
    expect(validatePasswords({ current: 'x', next: 'ক'.repeat(30), confirm: 'ক'.repeat(30) })).toEqual({ next: 'auth.changePassword.tooLong' }); // 90 bytes
    expect(validatePasswords({ current: 'same-password-1', next: 'same-password-1', confirm: 'same-password-1' })).toEqual({ next: 'auth.changePassword.sameAsCurrent' });
    expect(validatePasswords({ current: 'a', next: 'brand-new-password', confirm: 'brand-new-passwor' })).toEqual({ confirm: 'auth.changePassword.mismatch' });
    expect(validatePasswords({ current: '', next: 'brand-new-password', confirm: 'brand-new-password' })).toEqual({ current: 'common.required' });
    expect(validatePasswords({ current: 'a', next: 'brand-new-password', confirm: 'brand-new-password' })).toEqual({});
  });

  const limited = () => useAuthStore.setState({ user: SESSION({ role: 'owner', restaurantId: 'r1', mustChangePassword: true }).user, accessToken: 'tmp-token', status: 'authenticated', limited: 'password' });
  const mount = () => {
    const router = createMemoryRouter(
      [
        { path: '/change-password', element: <Suspense><ChangePasswordPage /></Suspense> },
        { path: '/admin', element: <p>admin home</p> },
        { path: '/login', element: <p>login page</p> },
      ],
      { initialEntries: ['/change-password'] },
    );
    render(<RouterProvider router={router} />);
  };
  const fillAll = (over = {}) => {
    type('বর্তমান পাসওয়ার্ড', over.current ?? 'Temp-Pass_123456');
    type('নতুন পাসওয়ার্ড', over.next ?? 'a-brand-new-password');
    type('নতুন পাসওয়ার্ড আবার দিন', over.confirm ?? over.next ?? 'a-brand-new-password');
  };
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'পাসওয়ার্ড বদলান' }));

  test('changes the password, lifts the restriction, and lands on the role home', async () => {
    limited();
    const api = mockApi({ 'POST /auth/change-password': SESSION({ role: 'owner', restaurantId: 'r1' }) });
    mount();
    expect(screen.getByText('আপনার পাসওয়ার্ড অস্থায়ী। চালিয়ে যেতে নতুন পাসওয়ার্ড দিন।')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'বাতিল' })).not.toBeInTheDocument(); // forced: no way around it
    fillAll();
    submit();
    expect(await screen.findByText('admin home')).toBeInTheDocument();
    expect(api.calls('POST /auth/change-password')[0].body).toEqual({ currentPassword: 'Temp-Pass_123456', newPassword: 'a-brand-new-password' });
    expect(api.mock.calls[0][1].headers.Authorization).toBe('Bearer tmp-token');
    expect(useAuthStore.getState().limited).toBeNull();
    expect(useAuthStore.getState().accessToken).toBe('access-1');
  });

  test('a live checklist ticks off the rules as the new password is typed', async () => {
    limited();
    mockApi({ 'POST /auth/change-password': SESSION({ role: 'owner' }) });
    mount();
    const rules = within(screen.getByRole('list', { name: 'পাসওয়ার্ডের শর্ত' })).getAllByRole('listitem');
    expect(rules.map((li) => li.textContent.includes('পূরণ হয়েছে'))).toEqual([false, false, false]);
    fillAll();
    expect(rules.map((li) => li.textContent.includes('পূরণ হয়েছে'))).toEqual([true, true, true]);
  });

  test('invalid input is stopped before the server is called', async () => {
    limited();
    const api = mockApi({ 'POST /auth/change-password': SESSION({ role: 'owner' }) });
    mount();
    fillAll({ next: 'short', confirm: 'other' });
    submit();
    expect(await screen.findByText('কমপক্ষে 10টি অক্ষর দিন')).toBeInTheDocument();
    expect(screen.getByText('দুটি পাসওয়ার্ড মেলেনি')).toBeInTheDocument();
    expect(api.calls('POST /auth/change-password')).toHaveLength(0);
  });

  test('a wrong current password is one request (no silent retry that would count as a second strike) and keeps the form filled', async () => {
    limited();
    const api = mockApi({ 'POST /auth/change-password': apiError(401, 'INVALID_CREDENTIALS'), 'POST /auth/refresh': SESSION({ role: 'owner' }) });
    mount();
    fillAll();
    submit();
    expect(await screen.findByText('ইমেইল/পাসওয়ার্ড বা পিন ভুল')).toBeInTheDocument();
    expect(api.calls('POST /auth/change-password')).toHaveLength(1);
    expect(api.calls('POST /auth/refresh')).toHaveLength(0);
    expect(screen.getByLabelText('নতুন পাসওয়ার্ড')).toHaveValue('a-brand-new-password');
  });

  test('an expired access token is refreshed once and the change is retried', async () => {
    limited();
    let first = true;
    const api = mockApi({
      'POST /auth/change-password': () => {
        if (first) {
          first = false;
          return apiError(401, 'TOKEN_INVALID');
        }
        return SESSION({ role: 'owner' });
      },
      'POST /auth/refresh': { accessToken: 'fresh', user: SESSION({ role: 'owner', mustChangePassword: true }).user },
    });
    mount();
    fillAll();
    submit();
    expect(await screen.findByText('admin home')).toBeInTheDocument();
    expect(api.calls('POST /auth/change-password')).toHaveLength(2);
    expect(api.calls('POST /auth/refresh')).toHaveLength(1);
  });

  test('a locked account shows the lock message', async () => {
    limited();
    mockApi({ 'POST /auth/change-password': apiError(401, 'ACCOUNT_LOCKED') });
    mount();
    fillAll();
    submit();
    expect(await screen.findByText('অ্যাকাউন্ট সাময়িকভাবে লক, কিছুক্ষণ পরে চেষ্টা করুন')).toBeInTheDocument();
  });

  test('anonymous visitors go to login', async () => {
    mockApi({});
    mount();
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });
});

describe('superadmin two-factor enrolment', () => {
  const limited2fa = () => useAuthStore.setState({ user: superUser.user, accessToken: 'lim-token', status: 'authenticated', limited: '2fa' });
  const mount = () => {
    const router = createMemoryRouter(
      [
        { path: '/2fa', element: <Suspense><TwoFactorPage /></Suspense> },
        { path: '/super', element: <p>super home</p> },
        { path: '/staff/waiter', element: <p>waiter home</p> },
        { path: '/login', element: <p>login page</p> },
      ],
      { initialEntries: ['/2fa'] },
    );
    render(<RouterProvider router={router} />);
  };
  const enrol = { secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/RestoQR:root@x.test?secret=JBSWY3DPEHPK3PXP&issuer=RestoQR' };
  const CODES = Array.from({ length: 10 }, (_, i) => `aaaa-bbbb-cccc-${String(i).padStart(4, '0')}`);

  test('start → QR + manual key → activate → recovery codes shown once → required tick → continue', async () => {
    limited2fa();
    const api = mockApi({ 'POST /auth/2fa/enroll': enrol, 'POST /auth/2fa/activate': { ...superUser, recoveryCodes: CODES } });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'সেটআপ শুরু করুন' }));

    expect(await screen.findByRole('img', { name: 'অথেনটিকেটর অ্যাপের জন্য QR কোড' })).toHaveAttribute('src', 'data:image/png;base64,QR');
    const qr = (await import('qrcode')).default;
    expect(qr.toDataURL).toHaveBeenCalledWith(enrol.otpauthUri, expect.any(Object));
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument(); // manual key, grouped
    expect(api.mock.calls[0][1].headers.Authorization).toBe('Bearer lim-token');

    fireEvent.change(screen.getByLabelText('অ্যাপের ৬ সংখ্যার কোড'), { target: { value: '12ab' } });
    fireEvent.click(screen.getByRole('button', { name: 'চালু করুন' }));
    expect(await screen.findByText('৬ সংখ্যার কোড দিন')).toBeInTheDocument();
    expect(api.calls('POST /auth/2fa/activate')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('অ্যাপের ৬ সংখ্যার কোড'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'চালু করুন' }));

    const list = await screen.findByRole('list', { name: 'রিকভারি কোডের তালিকা' });
    expect(list.querySelectorAll('li')).toHaveLength(10);
    expect(screen.getByRole('heading', { name: 'রিকভারি কোড সংরক্ষণ করুন' })).toHaveFocus();
    expect(screen.queryByText('JBSW Y3DP EHPK 3PXP')).not.toBeInTheDocument(); // the seed is gone once enrolled
    expect(useAuthStore.getState().limited).toBeNull(); // a full session now

    const next = screen.getByRole('button', { name: 'চালিয়ে যান' });
    expect(next).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'আমি কোডগুলো নিরাপদ জায়গায় সংরক্ষণ করেছি' }));
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(await screen.findByText('super home')).toBeInTheDocument();
  });

  test('recovery codes can be copied and printed', async () => {
    limited2fa();
    mockApi({ 'POST /auth/2fa/enroll': enrol, 'POST /auth/2fa/activate': { ...superUser, recoveryCodes: CODES } });
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'সেটআপ শুরু করুন' }));
    fireEvent.change(await screen.findByLabelText('অ্যাপের ৬ সংখ্যার কোড'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'চালু করুন' }));
    fireEvent.click(await screen.findByRole('button', { name: 'সব কপি করুন' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CODES.join('\n')));
    fireEvent.click(screen.getByRole('button', { name: 'প্রিন্ট করুন' }));
    expect(print).toHaveBeenCalled();
  });

  test('a wrong code keeps the user on the scan step with the mapped error', async () => {
    limited2fa();
    mockApi({ 'POST /auth/2fa/enroll': enrol, 'POST /auth/2fa/activate': apiError(401, 'TWO_FACTOR_INVALID') });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'সেটআপ শুরু করুন' }));
    fireEvent.change(await screen.findByLabelText('অ্যাপের ৬ সংখ্যার কোড'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'চালু করুন' }));
    expect(await screen.findByText('কোডটি সঠিক নয়')).toBeInTheDocument();
    expect(screen.getByLabelText('অ্যাপের ৬ সংখ্যার কোড')).toBeInTheDocument();
    expect(useAuthStore.getState().limited).toBe('2fa');
  });

  test('already enabled and unconfigured server are explained, not crashed', async () => {
    limited2fa();
    mockApi({ 'POST /auth/2fa/enroll': apiError(409, 'TWO_FACTOR_ALREADY_ENABLED') });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'সেটআপ শুরু করুন' }));
    expect(await screen.findByText('টু-ফ্যাক্টর আগেই চালু আছে')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'হোমে যান' })).toHaveAttribute('href', '/super');
  });

  test('without a QR library the manual key is still there', async () => {
    limited2fa();
    const qr = (await import('qrcode')).default;
    qr.toDataURL.mockRejectedValueOnce(new Error('no canvas'));
    mockApi({ 'POST /auth/2fa/enroll': enrol });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'সেটআপ শুরু করুন' }));
    expect(await screen.findByText(/QR দেখানো যায়নি/)).toBeInTheDocument();
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument();
  });

  test('only a superadmin can use it; anonymous goes to login', async () => {
    useAuthStore.setState({ user: { id: 'w', role: 'waiter', name: 'W' }, accessToken: 't', status: 'authenticated', limited: null });
    mount();
    expect(await screen.findByText('waiter home')).toBeInTheDocument();
    signedOut();
    mount();
    expect((await screen.findAllByText('login page')).length).toBeGreaterThan(0);
  });
});

describe('limited sessions are sent to the right screen and the screens are registered', () => {
  function app(limited, route = '/admin') {
    useAuthStore.setState({ user: SESSION({ role: 'owner', restaurantId: 'r1' }).user, accessToken: 't', status: 'authenticated', limited });
    const router = createMemoryRouter(
      [...authRoutes, { path: '/admin', element: <RequireRole roles={['owner']}><p>secret admin</p></RequireRole> }],
      { initialEntries: [route] },
    );
    render(<RouterProvider router={router} />);
  }

  test('registers /change-password, /2fa and /offline', () => {
    expect(authRoutes.map((r) => r.path).sort()).toEqual(['/2fa', '/change-password', '/offline']);
  });

  test("lim 'password' lands on the change-password form (no redirect loop)", async () => {
    app('password');
    expect(await screen.findByRole('heading', { name: 'নতুন পাসওয়ার্ড দিন' })).toBeInTheDocument();
  });

  test("lim '2fa' for a non-superadmin on /2fa is redirected away rather than stuck", async () => {
    app('2fa');
    // RequireRole sends the limited session to /2fa; TwoFactorPage then refuses a non-superadmin.
    await waitFor(() => expect(screen.queryByText('secret admin')).not.toBeInTheDocument());
  });
});
