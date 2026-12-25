import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import CashierHome from '../src/features/cashier/CashierHome.jsx';
import { queryClient } from '../src/lib/queryClient.js';
import { useStaffSound } from '../src/lib/staffSound.js';
import { frequencies, installFakeAudio, played } from './helpers/fakeAudio.js';
import { mockApi, renderScreen } from './helpers/render.jsx';
import { makeSocket } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

vi.setConfig({ testTimeout: 20_000 }); // first test of a file also loads the area's strings

const NONE = { waiter: false, kitchen: false, cashier: false };
const CASHIER_TONE = [1047, 784, 1047, 784];
const toggle = (name) => screen.getByRole('button', { name });
const billCall = { id: 'c1', tableId: 't1', tableLabel: 'T5', type: 'bill', at: new Date().toISOString() };

async function home() {
  mockApi({ 'GET /sessions': { items: [] } });
  renderScreen(<CashierHome />, { user: { role: 'cashier' } });
  await screen.findByText('কোনো খোলা টেবিল নেই');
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

describe('cashier sound toggle and bill alert', () => {
  test('a visible, labelled button reachable by keyboard; off by default, so a bill request is silent but still shown as a toast', async () => {
    await home();
    const button = toggle('শব্দ চালু করুন');
    expect(button).toBeVisible();
    expect(button.tagName).toBe('BUTTON');
    button.focus();
    expect(button).toHaveFocus();
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('শব্দ বন্ধ আছে');

    act(() => socket.current.trigger('call:new', billCall));
    expect(await screen.findByText('টেবিল T5 বিল চাইছে')).toBeInTheDocument();
    expect(played).toHaveLength(0);
  });

  test('turning it on is remembered under the cashier key and a bill request plays the cashier tone', async () => {
    await home();
    fireEvent.click(toggle('শব্দ চালু করুন'));
    await waitFor(() => expect(toggle('শব্দ বন্ধ করুন')).toBeInTheDocument());
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('বিল চাইলে শব্দ হবে');
    expect(localStorage.getItem('cashier.sound')).toBe('1');
    expect(localStorage.getItem('waiter.sound')).toBeNull();
    expect(frequencies()).toEqual(CASHIER_TONE); // feedback

    played.length = 0;
    act(() => socket.current.trigger('call:new', billCall));
    expect(frequencies()).toEqual(CASHIER_TONE);
    expect(await screen.findByText('টেবিল T5 বিল চাইছে')).toBeInTheDocument();
  });

  test('a plain "call the waiter" is not the cashier\'s business: no sound, no toast', async () => {
    useStaffSound.setState({ prefs: { ...NONE, cashier: true }, unlocked: true });
    await home();
    act(() => socket.current.trigger('call:new', { ...billCall, type: 'waiter' }));
    expect(played).toHaveLength(0);
    expect(screen.queryByText(/বিল চাইছে/)).not.toBeInTheDocument();
  });

  test('turning it off silences bill requests', async () => {
    await home();
    fireEvent.click(toggle('শব্দ চালু করুন'));
    fireEvent.click(await screen.findByRole('button', { name: 'শব্দ বন্ধ করুন' }));
    expect(localStorage.getItem('cashier.sound')).toBe('0');
    played.length = 0;
    act(() => socket.current.trigger('call:new', billCall));
    expect(played).toHaveLength(0);
  });

  test('remembered but blocked by the browser: one line says so, and the first tap unlocks it', async () => {
    useStaffSound.setState({ prefs: { ...NONE, cashier: true }, unlocked: false });
    await home();
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('ব্রাউজার শব্দ আটকে রেখেছে — স্ক্রিনে একবার ট্যাপ করুন');
    act(() => socket.current.trigger('call:new', billCall));
    expect(played).toHaveLength(0);

    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(useStaffSound.getState().unlocked).toBe(true));
    act(() => socket.current.trigger('call:new', { ...billCall, id: 'c2' }));
    expect(frequencies()).toEqual(CASHIER_TONE);
  });
});
