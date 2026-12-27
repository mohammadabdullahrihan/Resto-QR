import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useAuthStore } from '../src/stores/authStore.js';
import { mockApi, renderScreen } from './helpers/render.jsx';

// The Firebase web SDK never runs in tests: both libraries that wrap it are replaced.
const google = vi.hoisted(() => ({ config: null, idToken: vi.fn() }));
vi.mock('../src/lib/googleAuth.js', () => ({ googleConfig: () => Promise.resolve(google.config), googleIdToken: (...a) => google.idToken(...a), firebaseAuth: vi.fn() }));
const link = vi.hoisted(() => ({ send: vi.fn(), isLink: vi.fn(), token: vi.fn(), pending: null, cleared: vi.fn() }));
vi.mock('../src/lib/emailLink.js', () => ({
  sendEmailLink: (...a) => link.send(...a),
  isEmailLink: () => link.isLink(),
  emailLinkIdToken: (...a) => link.token(...a),
  pendingEmailLink: () => link.pending,
  clearEmailLink: () => link.cleared(),
}));

import LoginPage from '../src/features/auth/LoginPage.jsx';
import RegisterPage from '../src/features/auth/RegisterPage.jsx';
import EmailLinkPage from '../src/features/auth/EmailLinkPage.jsx';

const ON = { enabled: true, firebase: { apiKey: 'k', authDomain: 'x.firebaseapp.com', projectId: 'x', appId: null }, emailLink: true, turnstileSiteKey: null };
const SESSION = { accessToken: 'tok', user: { id: 'u1', name: 'Sara', role: 'owner', email: 'sara@example.com', avatarUrl: null } };

beforeEach(() => {
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
  google.config = ON;
  google.idToken.mockReset().mockResolvedValue('google-id-token');
  link.send.mockReset().mockResolvedValue(undefined);
  link.isLink.mockReset().mockResolvedValue(true);
  link.token.mockReset().mockResolvedValue('link-id-token');
  link.cleared.mockReset();
  link.pending = null;
});

const login = () => renderScreen(<LoginPage />, { path: '/login', route: '/login' });
const register = () => renderScreen(<RegisterPage />, { path: '/register', route: '/register' });
const linkPage = () => renderScreen(<EmailLinkPage />, { path: '/auth/email', route: '/auth/email?apiKey=x&oobCode=y' });

describe('login: Google and email link', () => {
  test('nothing extra appears while the API says sign-in with Google is off', async () => {
    google.config = { enabled: false, firebase: null, emailLink: false, turnstileSiteKey: null };
    login();
    await screen.findByRole('button', { name: 'প্রবেশ করুন' });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'লিংক পাঠান' })).toBeNull();
  });

  test('Google sign-in sends the ID token and lands the user home', async () => {
    const api = mockApi({ 'POST /auth/google': SESSION });
    login();
    fireEvent.click(await screen.findByRole('button', { name: /Google দিয়ে চালিয়ে যান/ }));
    await waitFor(() => expect(api.calls('POST /auth/google')).toHaveLength(1));
    expect(api.calls('POST /auth/google')[0].body).toEqual({ idToken: 'google-id-token' });
    await waitFor(() => expect(useAuthStore.getState().user?.role).toBe('owner'));
  });

  test('the server answering "no account" shows its message and a link to sign up', async () => {
    mockApi({ 'POST /auth/google': [404, { error: { code: 'GOOGLE_NOT_REGISTERED', message: 'x' } }] });
    login();
    fireEvent.click(await screen.findByRole('button', { name: /Google দিয়ে চালিয়ে যান/ }));
    expect(await screen.findByRole('link', { name: 'নতুন রেস্টুরেন্ট খুলুন' })).toHaveAttribute('href', '/register');
  });

  test('an email link: a bad address is refused on the page, a good one sends the link and says so', async () => {
    login();
    const field = await screen.findByLabelText('অথবা ইমেইলে লগইন লিংক নিন');
    fireEvent.change(field, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'লিংক পাঠান' }));
    expect(await screen.findByText('সঠিক ইমেইল ঠিকানা লিখুন')).toBeInTheDocument();
    expect(link.send).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: ' Sara@Example.com ' } });
    fireEvent.click(screen.getByRole('button', { name: 'লিংক পাঠান' }));
    await waitFor(() => expect(link.send).toHaveBeenCalledWith({ email: 'sara@example.com', mode: 'login', extra: {} }));
    expect(await screen.findByText(/sara@example\.com ঠিকানায় একটা লিংক পাঠিয়েছি/)).toBeInTheDocument();
  });

  test('a failing send shows the app-language message', async () => {
    link.send.mockRejectedValue(Object.assign(new Error('x'), { code: 'EMAIL_LINK_OFF' }));
    login();
    fireEvent.change(await screen.findByLabelText('অথবা ইমেইলে লগইন লিংক নিন'), { target: { value: 'sara@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'লিংক পাঠান' }));
    expect(await screen.findByText(/ইমেইল লিংকে ঢোকা এখন চালু নেই/)).toBeInTheDocument();
  });
});

describe('register: Google and email link', () => {
  test('the restaurant name is checked before anything is opened or sent', async () => {
    register();
    fireEvent.click(await screen.findByRole('button', { name: /Google দিয়ে সাইন আপ/ }));
    expect(await screen.findByText('রেস্টুরেন্টের নাম লিখুন, ২ থেকে ৮০ অক্ষর')).toBeInTheDocument();
    expect(google.idToken).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('অথবা ইমেইলে সাইন আপ লিংক নিন'), { target: { value: 'sara@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'লিংক পাঠান' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(link.send).not.toHaveBeenCalled();
  });

  test('Google sign-up posts the name and the optional code', async () => {
    const api = mockApi({ 'POST /auth/google/register': [201, SESSION] });
    register();
    fireEvent.change(await screen.findByLabelText(/রেস্টুরেন্টের নাম/), { target: { value: 'Sara Kitchen' } });
    fireEvent.change(screen.getByLabelText(/রেস্টুরেন্ট কোড/), { target: { value: 'Sara-Kitchen' } });
    fireEvent.click(screen.getByRole('button', { name: /Google দিয়ে সাইন আপ/ }));
    await waitFor(() => expect(api.calls('POST /auth/google/register')).toHaveLength(1));
    expect(api.calls('POST /auth/google/register')[0].body).toEqual({ idToken: 'google-id-token', restaurantName: 'Sara Kitchen', restaurantSlug: 'sara-kitchen' });
  });

  test('an email sign-up link keeps the name and code for the page the link opens', async () => {
    register();
    fireEvent.change(await screen.findByLabelText(/রেস্টুরেন্টের নাম/), { target: { value: 'Sara Kitchen' } });
    fireEvent.change(screen.getByLabelText('অথবা ইমেইলে সাইন আপ লিংক নিন'), { target: { value: 'sara@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'লিংক পাঠান' }));
    await waitFor(() => expect(link.send).toHaveBeenCalledWith({ email: 'sara@example.com', mode: 'register', extra: { restaurantName: 'Sara Kitchen' } }));
  });
});

describe('/auth/email: where the link lands', () => {
  test('an address that is not a sign-in link says so and sends nothing', async () => {
    link.isLink.mockResolvedValue(false);
    const api = mockApi({});
    linkPage();
    expect(await screen.findByText(/এই লিংকটা কাজ করছে না/)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  test('a sign-in: finishes the link, posts the ID token to /auth/google and clears the kept address', async () => {
    link.pending = { email: 'sara@example.com', mode: 'login' };
    const api = mockApi({ 'POST /auth/google': SESSION });
    linkPage();
    fireEvent.click(await screen.findByRole('button', { name: 'চালিয়ে যান' }));
    await waitFor(() => expect(api.calls('POST /auth/google')).toHaveLength(1));
    expect(link.token).toHaveBeenCalledWith('sara@example.com');
    expect(api.calls('POST /auth/google')[0].body).toEqual({ idToken: 'link-id-token' });
    await waitFor(() => expect(link.cleared).toHaveBeenCalled());
  });

  test('a sign-up: posts the kept restaurant name to /auth/google/register', async () => {
    link.pending = { email: 'sara@example.com', mode: 'register', restaurantName: 'Sara Kitchen', restaurantSlug: 'sara' };
    const api = mockApi({ 'POST /auth/google/register': [201, SESSION] });
    linkPage();
    fireEvent.click(await screen.findByRole('button', { name: 'রেস্টুরেন্ট খুলুন' }));
    await waitFor(() => expect(api.calls('POST /auth/google/register')).toHaveLength(1));
    expect(api.calls('POST /auth/google/register')[0].body).toEqual({ idToken: 'link-id-token', restaurantName: 'Sara Kitchen', restaurantSlug: 'sara' });
  });

  test('opened on another device: the address is asked for, and a bad one is refused on the page', async () => {
    const api = mockApi({});
    linkPage();
    const field = await screen.findByLabelText('যে ইমেইলে লিংক পেয়েছেন');
    fireEvent.click(screen.getByRole('button', { name: 'চালিয়ে যান' }));
    expect(await screen.findByText('সঠিক ইমেইল ঠিকানা লিখুন')).toBeInTheDocument();
    expect(link.token).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'nope' } });
    expect(api).not.toHaveBeenCalled();
  });

  test('an expired link shows its message and a way back', async () => {
    link.pending = { email: 'sara@example.com', mode: 'login' };
    link.token.mockRejectedValue(Object.assign(new Error('x'), { code: 'EMAIL_LINK_EXPIRED' }));
    mockApi({});
    linkPage();
    fireEvent.click(await screen.findByRole('button', { name: 'চালিয়ে যান' }));
    expect(await screen.findByText(/লিংকের মেয়াদ শেষ/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'লগইন পেজে ফিরুন' })).toBeInTheDocument();
  });
});
