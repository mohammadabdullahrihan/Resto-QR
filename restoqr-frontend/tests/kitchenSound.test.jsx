import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import KitchenHome from '../src/features/kitchen/KitchenHome.jsx';
import { queryClient } from '../src/lib/queryClient.js';
import { useStaffSound } from '../src/lib/staffSound.js';
import { frequencies, installFakeAudio, played } from './helpers/fakeAudio.js';
import { mockApi, renderScreen } from './helpers/render.jsx';
import { makeSocket } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

vi.setConfig({ testTimeout: 20_000 }); // first test of a file also loads the area's strings

const NONE = { waiter: false, kitchen: false, cashier: false };
const KITCHEN_TONE = [784, 784, 784];
const toggle = (name) => screen.getByRole('button', { name });

async function board() {
  mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
  renderScreen(<KitchenHome />, { user: { role: 'kitchen' } });
  await screen.findByText('কোনো অর্ডার নেই');
}

beforeEach(() => {
  socket.current = makeSocket();
  localStorage.clear();
  installFakeAudio();
  useStaffSound.setState({ prefs: NONE, unlocked: false });
});
afterEach(() => {
  queryClient.clear();
});

describe('kitchen sound toggle', () => {
  test('a visible, labelled button; off by default, so a new order is silent (the live-region announcement still happens)', async () => {
    await board();
    expect(toggle('শব্দ চালু করুন')).toBeVisible();
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('শব্দ বন্ধ আছে');
    act(() => socket.current.trigger('order:confirmed', { id: 'o1', orderNo: 7, tableLabel: '3', items: [] }));
    expect(played).toHaveLength(0);
    const live = screen.getAllByRole('status').find((el) => el.className.includes('sr-only'));
    expect(live).toHaveTextContent('নতুন অর্ডার #7');
  });

  test('is a real button, reachable with the keyboard, at staff size (48 px)', async () => {
    await board();
    const button = toggle('শব্দ চালু করুন');
    expect(button.tagName).toBe('BUTTON');
    expect(button).not.toHaveAttribute('tabindex', '-1');
    expect(button).toHaveClass('h-12');
    button.focus();
    expect(button).toHaveFocus();
  });

  test('turning it on plays a test tone, is remembered under the kitchen key only, and then a confirmed order plays the kitchen tone', async () => {
    await board();
    fireEvent.click(toggle('শব্দ চালু করুন'));
    await waitFor(() => expect(toggle('শব্দ বন্ধ করুন')).toBeInTheDocument());
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('নতুন অর্ডারে শব্দ হবে');
    expect(localStorage.getItem('kitchen.sound')).toBe('1');
    expect(localStorage.getItem('waiter.sound')).toBeNull();
    expect(frequencies()).toEqual(KITCHEN_TONE); // feedback

    played.length = 0;
    act(() => socket.current.trigger('order:confirmed', { id: 'o1', orderNo: 7, tableLabel: '3', items: [] }));
    expect(frequencies()).toEqual(KITCHEN_TONE);
    expect(played.every((p) => p.type === 'triangle')).toBe(true); // not the waiter's sine chime
  });

  test('turning it off silences the board and is remembered', async () => {
    await board();
    fireEvent.click(toggle('শব্দ চালু করুন'));
    fireEvent.click(await screen.findByRole('button', { name: 'শব্দ বন্ধ করুন' }));
    expect(localStorage.getItem('kitchen.sound')).toBe('0');
    played.length = 0;
    act(() => socket.current.trigger('order:confirmed', { id: 'o2', orderNo: 8, tableLabel: '4', items: [] }));
    expect(played).toHaveLength(0);
  });

  test('a waiter\'s remembered choice does not switch the kitchen on', async () => {
    useStaffSound.setState({ prefs: { ...NONE, waiter: true }, unlocked: true });
    await board();
    act(() => socket.current.trigger('order:confirmed', { id: 'o1', orderNo: 7, tableLabel: '3', items: [] }));
    expect(played).toHaveLength(0);
  });

  test('remembered but blocked by the browser: one line says so, and the first tap unlocks it', async () => {
    useStaffSound.setState({ prefs: { ...NONE, kitchen: true }, unlocked: false });
    await board();
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('ব্রাউজার শব্দ আটকে রেখেছে — স্ক্রিনে একবার ট্যাপ করুন');
    act(() => socket.current.trigger('order:confirmed', { id: 'o1', orderNo: 7, tableLabel: '3', items: [] }));
    expect(played).toHaveLength(0);

    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(useStaffSound.getState().unlocked).toBe(true));
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('নতুন অর্ডারে শব্দ হবে');
    act(() => socket.current.trigger('order:confirmed', { id: 'o2', orderNo: 8, tableLabel: '3', items: [] }));
    expect(frequencies()).toEqual(KITCHEN_TONE);
  });
});
