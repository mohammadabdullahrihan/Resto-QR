import { act, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionRoot } from '../src/components/motion/index.js';
import CountUp from '../src/components/staff/CountUp.jsx';
import SoftCard from '../src/components/staff/SoftCard.jsx';
import { AnimatedList, ListItem } from '../src/components/staff/AnimatedList.jsx';
import SuccessBurst from '../src/components/staff/SuccessBurst.jsx';
import AdminLayout from '../src/features/admin/AdminLayout.jsx';
import { useAuthStore } from '../src/stores/authStore.js';
import { mockApi } from './helpers/render.jsx';
import { formatTaka } from '../src/lib/money.js';

const wrap = (ui) => render(<MotionRoot>{ui}</MotionRoot>);

describe('CountUp', () => {
  test('counts up to the real value, then follows a changed value; the same value again changes nothing', async () => {
    const { rerender, container } = wrap(<CountUp value={1250000} format={formatTaka} step={100} duration={0.05} />);
    await waitFor(() => expect(container).toHaveTextContent('৳12,500'));
    rerender(
      <MotionRoot>
        <CountUp value={1250000} format={formatTaka} step={100} duration={0.05} />
      </MotionRoot>,
    );
    expect(container).toHaveTextContent('৳12,500');
    rerender(
      <MotionRoot>
        <CountUp value={999900} format={formatTaka} step={100} duration={0.05} />
      </MotionRoot>,
    );
    await waitFor(() => expect(container).toHaveTextContent('৳9,999'));
  });

  test('the end value is exact even when the paisa are not whole taka', async () => {
    const { container } = wrap(<CountUp value={12050} format={formatTaka} step={100} duration={0.05} />);
    await waitFor(() => expect(container).toHaveTextContent('৳120.50'));
  });

  test('a zero shows at once', () => {
    const { container } = wrap(<CountUp value={0} />);
    expect(container).toHaveTextContent('0');
  });
});

describe('AnimatedList', () => {
  const List = ({ ids }) => (
    <MotionRoot>
      <AnimatedList>
        {ids.map((id, i) => (
          <ListItem key={id} index={i}>
            {id}
          </ListItem>
        ))}
      </AnimatedList>
    </MotionRoot>
  );

  test('rows come and go with the data, and keep their place when another one is added', async () => {
    const { rerender } = render(<List ids={['a', 'b']} />);
    expect(screen.getAllByRole('listitem').map((n) => n.textContent)).toEqual(['a', 'b']);
    rerender(<List ids={['c', 'a', 'b']} />);
    expect(screen.getAllByRole('listitem').map((n) => n.textContent)).toEqual(['c', 'a', 'b']);
    rerender(<List ids={['c', 'b']} />);
    await waitFor(() => expect(screen.getAllByRole('listitem').map((n) => n.textContent)).toEqual(['c', 'b']));
  });
});

describe('SoftCard and SuccessBurst', () => {
  test('SoftCard wraps its content in the ring and the inner panel; bare keeps only the ring', () => {
    wrap(
      <>
        <SoftCard data-testid="a">one</SoftCard>
        <SoftCard bare data-testid="b">
          <button type="button">two</button>
        </SoftCard>
      </>,
    );
    expect(screen.getByTestId('a')).toHaveClass('rounded-3xl', 'border-surface', 'bg-surface-2');
    expect(within(screen.getByTestId('a')).getByText('one')).toHaveClass('rounded-2xl', 'bg-surface');
    expect(screen.getByTestId('b').firstElementChild).toBe(screen.getByRole('button', { name: 'two' }));
  });

  test('the success mark is decorative', () => {
    wrap(<SuccessBurst />);
    expect(screen.getByTestId('success-burst')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('admin navigation pill', () => {
  test('one pill sits in the current entry and moves to the next one', async () => {
    mockApi({ 'GET /restaurant': { restaurant: { name: 'ডেমো', logo: null } }, 'GET /outlets': { outlets: [] } });
    useAuthStore.setState({ user: { id: 'u1', name: 'T', role: 'owner' }, accessToken: 't', status: 'authenticated', limited: null });
    const router = createMemoryRouter(
      [{ path: '/admin', element: <AdminLayout />, children: [{ index: true, element: <p>home</p> }, { path: 'menu', element: <p>menu page</p> }] }],
      { initialEntries: ['/admin/menu'] },
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MotionRoot>
          <RouterProvider router={router} />
        </MotionRoot>
      </QueryClientProvider>,
    );
    const nav = screen.getByRole('navigation', { name: 'অ্যাডমিন মেনু' });
    const pills = () => nav.querySelectorAll('li a > span.absolute');
    const menu = within(nav).getByRole('link', { name: 'মেনু' });
    expect(menu).toHaveAttribute('aria-current', 'page');
    expect(pills()).toHaveLength(1);
    expect(menu.contains(pills()[0])).toBe(true);

    await act(async () => {
      await router.navigate('/admin');
    });
    const dash = within(nav).getByRole('link', { name: 'ড্যাশবোর্ড' });
    await waitFor(() => expect(dash.contains(pills()[0])).toBe(true));
    expect(pills()).toHaveLength(1);
  });
});
