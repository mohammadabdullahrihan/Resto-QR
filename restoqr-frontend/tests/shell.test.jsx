import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/i18n/index.js';
import { EmptyState, ToastViewport } from '../src/components/ui/index.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useSocketStore } from '../src/stores/socketStore.js';
import { mockApi, renderScreen } from './helpers/render.jsx';
import { makeSocket } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

import StaffLayout from '../src/components/StaffLayout.jsx';
import PageHeader from '../src/components/PageHeader.jsx';
import LanguageToggle from '../src/components/LanguageToggle.jsx';
import OfflineBadge from '../src/components/OfflineBadge.jsx';
import SocketStrip from '../src/components/SocketStrip.jsx';
import LoginPage from '../src/features/auth/LoginPage.jsx';

function mountLayout() {
  useAuthStore.setState({ user: { id: 'u1', name: 'T', role: 'owner' }, accessToken: 'tok', status: 'authenticated', limited: null });
  const router = createMemoryRouter(
    [
      {
        element: <StaffLayout />,
        children: [
          { path: '/a', element: (<><PageHeader title="Orders" /><Link to="/b">go b</Link></>) },
          { path: '/b', element: <PageHeader title="Tables" /> },
        ],
      },
    ],
    { initialEntries: ['/a'] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
      <ToastViewport />
    </QueryClientProvider>,
  );
  return { ...utils, router };
}

beforeEach(() => {
  socket.current = makeSocket();
  mockApi({ 'GET /orders': { items: [] } });
});

describe('StaffLayout', () => {
  test('staff density on the root and on <body> (for portalled sheets), removed again on unmount', async () => {
    const { container, unmount } = mountLayout();
    await screen.findByRole('heading', { name: 'Orders' });
    expect(container.querySelector('[data-density="staff"]')).not.toBeNull();
    expect(document.body.dataset.density).toBe('staff');
    unmount();
    expect(document.body.dataset.density).toBeUndefined();
  });

  test('a skip link is the first tab stop and moves focus to <main>; a route change focuses <main> and sets the title', async () => {
    mountLayout();
    await screen.findByRole('heading', { name: 'Orders' });
    expect(document.title).toBe('Orders · RestoQR');
    const skip = screen.getByRole('link', { name: /Skip to content|মূল অংশে যান/ });
    expect(skip).toHaveAttribute('href', '#main');
    fireEvent.click(skip);
    const main = screen.getByRole('main');
    expect(main).toHaveFocus();
    expect(main).toHaveAttribute('tabindex', '-1');

    screen.getByRole('link', { name: 'go b' }).focus();
    fireEvent.click(screen.getByRole('link', { name: 'go b' }));
    await screen.findByRole('heading', { name: 'Tables' });
    expect(main).toHaveFocus();
    expect(document.title).toBe('Tables · RestoQR');
  });
});

describe('header status regions', () => {
  test('OfflineBadge keeps its role=status wrapper mounted and fills it when offline', () => {
    useAuthStore.setState({ user: { id: 'u1', name: 'T', role: 'waiter' }, status: 'authenticated', limited: null });
    render(<OfflineBadge />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    act(() => useAuthStore.setState({ status: 'authenticated_offline' }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent(/Offline|অফলাইন/);
  });

  test('SocketStrip keeps its role=status wrapper mounted and fills it when the live connection is down', () => {
    render(<SocketStrip />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    act(() => useSocketStore.setState({ status: 'down' }));
    expect(screen.getByRole('status')).toBe(region);
    expect(region).not.toBeEmptyDOMElement();
    act(() => useSocketStore.setState({ status: 'idle' }));
  });
});

describe('LanguageToggle', () => {
  test('lang names the language the label is written in (the one it switches to)', () => {
    renderScreen(<LanguageToggle />, { language: 'bn' });
    expect(screen.getByRole('button')).toHaveAttribute('lang', 'en');
  });
});

describe('EmptyState as a page', () => {
  test('page renders inside <main> with an h1 title', () => {
    render(<EmptyState page as="h1" title="Page not found" />);
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1, name: 'Page not found' }));
  });
});

describe('LoginPage validation', () => {
  // The page itself reads GET /auth/google/config (D54); what must never happen is a login request with bad input.
  const expectNoLoginRequest = (api) => expect(api.mock.calls.filter(([, init]) => init?.method !== 'GET')).toEqual([]);
  beforeEach(() => useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null }));
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'প্রবেশ করুন' }));

  test('forms are noValidate: empty and malformed input shows the app-language error under the field and sends nothing', async () => {
    const api = mockApi({});
    renderScreen(<LoginPage />, { path: '/login', route: '/login' });
    expect(screen.getByRole('button', { name: 'প্রবেশ করুন' }).closest('form')).toHaveAttribute('novalidate');
    submit();
    expect(await screen.findByText('ইমেইল লিখুন')).toBeInTheDocument();
    expect(screen.getByText('পাসওয়ার্ড লিখুন')).toBeInTheDocument();
    expect(screen.getByLabelText('ইমেইল')).toHaveFocus();
    expect(screen.getByLabelText('ইমেইল')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(screen.getByLabelText('ইমেইল'), { target: { value: 'nope' } });
    fireEvent.change(screen.getByLabelText('পাসওয়ার্ড'), { target: { value: 'x' } });
    submit();
    expect(await screen.findByText(/সঠিক ইমেইল লিখুন/)).toBeInTheDocument();
    expectNoLoginRequest(api);
  });

  test('the PIN form wants 4 to 6 digits and a restaurant code', async () => {
    localStorage.removeItem('lastRestaurantCode');
    const api = mockApi({});
    renderScreen(<LoginPage />, { path: '/login', route: '/login' });
    fireEvent.click(screen.getByRole('tab', { name: 'পিন দিয়ে' }));
    fireEvent.change(screen.getByLabelText('পিন'), { target: { value: '12' } });
    submit();
    expect(await screen.findByText('রেস্টুরেন্ট কোড লিখুন')).toBeInTheDocument();
    expect(screen.getByText('৪ থেকে ৬ সংখ্যার পিন লিখুন')).toBeInTheDocument();
    expectNoLoginRequest(api);
  });
});
