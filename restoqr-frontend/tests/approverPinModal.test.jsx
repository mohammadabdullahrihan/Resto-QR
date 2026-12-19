import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import '../src/i18n/index.js';
import ApproverPinModal from '../src/components/ApproverPinModal.jsx';
import { ApiError } from '../src/lib/api.js';
import { queryClient } from '../src/lib/queryClient.js';
import { useAuthStore } from '../src/stores/authStore.js';

const APPROVERS = [{ id: 'm1', name: 'রহিম', role: 'manager' }, { id: 'o1', name: 'করিম', role: 'owner' }];
const realFetch = globalThis.fetch;

beforeEach(() => {
  queryClient.clear();
  useAuthStore.setState({ user: { id: 'c1', role: 'cashier', name: 'C' }, accessToken: 't', status: 'authenticated' });
  globalThis.fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ items: APPROVERS }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const open = (props = {}) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ApproverPinModal open onClose={() => {}} onSubmit={vi.fn()} {...props} />
    </QueryClientProvider>,
  );
const press = (...digits) => digits.forEach((d) => fireEvent.click(screen.getByRole('button', { name: d })));

describe('ApproverPinModal', () => {
  test('lists the approvers, masks the PIN, and submits approverId + pin from the keypad', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    open({ onSubmit });
    await screen.findByRole('combobox');
    expect(screen.getAllByRole('option')).toHaveLength(2);

    press('1', '2');
    expect(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ })).toBeDisabled(); // fewer than 4 digits
    press('3', '4');
    expect(screen.getByRole('img', { name: /4/ })).toBeInTheDocument(); // dots, never the digits
    expect(screen.queryByText('1234')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ approverId: 'm1', pin: '1234' }));
  });

  test('can pick another approver, caps the PIN at 6 digits, and erase removes the last digit', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    open({ onSubmit });
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'o1' } });
    press('1', '2', '3', '4', '5', '6', '7');
    fireEvent.click(screen.getByRole('button', { name: /শেষ অঙ্ক মুছুন|Delete last digit/ }));
    fireEvent.click(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ approverId: 'o1', pin: '12345' }));
  });

  test('a wrong PIN shows the message and clears the PIN; SELF_APPROVAL keeps it', async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS', 'x')).mockRejectedValueOnce(new ApiError(403, 'SELF_APPROVAL', 'x'));
    open({ onSubmit });
    await screen.findByRole('combobox');
    press('1', '1', '1', '1');
    fireEvent.click(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/ভুল|Wrong/);
    expect(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ })).toBeDisabled(); // PIN cleared

    press('2', '2', '2', '2');
    fireEvent.click(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ }));
    expect(await screen.findByText(/নিজের অনুরোধ|your own request/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ })).toBeEnabled(); // kept: pick another approver
  });

  test('a denial needs a written reason; nobody to ask shows the empty message; the keyboard works too', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    open({ onSubmit, noteRequired: true });
    await screen.findByRole('combobox');
    for (const d of '9999') fireEvent.keyDown(screen.getByRole('combobox'), { key: d });
    expect(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ })).toBeDisabled(); // no reason yet
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ঠিক নয়' } });
    fireEvent.click(screen.getByRole('button', { name: /নিশ্চিত করুন|Confirm/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ approverId: 'm1', pin: '9999', note: 'ঠিক নয়' }));
  });

  test('with no approvers it says so instead of showing a keypad', async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    open();
    expect(await screen.findByText(/কোনো অনুমোদনকারী নেই|No approvers/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1' })).not.toBeInTheDocument();
  });
});
