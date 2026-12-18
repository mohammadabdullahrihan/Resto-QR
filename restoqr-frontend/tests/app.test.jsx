import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/i18n/index.js';
import RequireRole from '../src/features/auth/RequireRole.jsx';
import { useAuthStore } from '../src/stores/authStore.js';

function renderAt(roles) {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <p>login page</p> },
      { path: '/staff/waiter', element: <p>waiter home</p> },
      {
        path: '/admin',
        element: (
          <RequireRole roles={roles}>
            <p>secret admin</p>
          </RequireRole>
        ),
      },
    ],
    { initialEntries: ['/admin'] },
  );
  render(<RouterProvider router={router} />);
}

describe('RequireRole', () => {
  test('sends anonymous users to login', () => {
    useAuthStore.setState({ user: null, status: 'anonymous' });
    renderAt(['owner']);
    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  test('redirects a waiter away from admin pages', () => {
    useAuthStore.setState({ user: { id: '1', role: 'waiter', name: 'W' }, status: 'authenticated' });
    renderAt(['owner']);
    expect(screen.queryByText('secret admin')).not.toBeInTheDocument();
    expect(screen.getByText('waiter home')).toBeInTheDocument();
  });

  test('lets an owner in', () => {
    useAuthStore.setState({ user: { id: '1', role: 'owner', name: 'O' }, status: 'authenticated' });
    renderAt(['owner']);
    expect(screen.getByText('secret admin')).toBeInTheDocument();
  });
});
