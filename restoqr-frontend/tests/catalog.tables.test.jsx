import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import TablesPage from '../src/features/admin/catalog/TablesPage.jsx';
import QrPrintPage from '../src/features/admin/catalog/QrPrintPage.jsx';
import { findPageAlert } from './opsPageAlert.js';

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async (url) => `data:image/png;base64,${btoa(url)}`) } }));

// The first screen of a file loads lazily and CI machines are shared: give async queries room.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 30000 });

const tables = [
  { id: 't1', label: 'T1', section: 'নিচতলা', capacity: 4, isActive: true, qrToken: 'tok1', qrRotatedAt: null },
  { id: 't2', label: 'T2', section: null, capacity: 2, isActive: false, qrToken: 'tok2', qrRotatedAt: null },
  { id: 't3', label: 'T3', section: null, capacity: 6, isActive: true, qrToken: 'tok3', qrRotatedAt: null },
];
const list = { 'GET /tables': { items: tables } };
const show = () => renderScreen(<TablesPage />, { user: { role: 'owner' } });

describe('A3 tables', () => {
  test('lists tables with their state in words', async () => {
    mockApi(list);
    show();
    expect(await screen.findByText('T1')).toBeInTheDocument();
    expect(screen.getByText('নিচতলা')).toBeInTheDocument();
    expect(screen.getAllByText('সক্রিয়')).toHaveLength(2);
    expect(screen.getByText('নিষ্ক্রিয়')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /QR শিট প্রিন্ট/ })).toHaveAttribute('href', '/admin/tables/print');
  });

  test('empty state offers the first table', async () => {
    mockApi({ 'GET /tables': { items: [] } });
    show();
    expect(await screen.findByText('প্রথম টেবিল যোগ করুন')).toBeInTheDocument();
  });

  test('error shows a card with Retry', async () => {
    let fail = true;
    mockApi({ 'GET /tables': () => (fail ? apiError(500, 'INTERNAL') : { items: tables }) });
    show();
    expect(await findPageAlert()).toHaveTextContent('কিছু একটা ভুল হয়েছে');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('T1')).toBeInTheDocument();
  });

  test('adds a table: validates the name, sends label/section/capacity', async () => {
    const fetch = mockApi({ ...list, 'POST /tables': [201, { table: tables[0] }] });
    show();
    await screen.findByText('T1');
    fireEvent.click(screen.getAllByRole('button', { name: 'টেবিল যোগ করুন' })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'সেভ করুন' }));
    expect(await within(dialog).findByText('টেবিলের নাম লিখুন')).toBeInTheDocument();
    expect(fetch.calls('POST /tables')).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText('টেবিলের নাম'), { target: { value: 'T9' } });
    fireEvent.change(within(dialog).getByLabelText('আসন'), { target: { value: '৬' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'সেভ করুন' }));
    await waitFor(() => expect(fetch.calls('POST /tables')).toHaveLength(1));
    expect(fetch.calls('POST /tables')[0].body).toEqual({ label: 'T9', capacity: 6 });
  });

  test('duplicate label is shown on the field', async () => {
    mockApi({ ...list, 'POST /tables': apiError(409, 'DUPLICATE') });
    show();
    await screen.findByText('T1');
    fireEvent.click(screen.getAllByRole('button', { name: 'টেবিল যোগ করুন' })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('টেবিলের নাম'), { target: { value: 'T1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'সেভ করুন' }));
    expect(await within(dialog).findByText('এই লেবেল ইতিমধ্যে আছে')).toBeInTheDocument();
  });

  test('rotating the QR needs confirmation and warns the old print stops working', async () => {
    const fetch = mockApi({ ...list, 'POST /tables/:id/rotate-qr': { table: tables[0] } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'QR নতুন করুন T1' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/পুরনো প্রিন্ট করা QR আর কাজ করবে না/)).toBeInTheDocument();
    expect(fetch.calls('POST /tables/:id/rotate-qr')).toHaveLength(0); // nothing sent yet
    fireEvent.click(within(dialog).getByRole('button', { name: 'QR নতুন করুন' }));
    await waitFor(() => expect(fetch.calls('POST /tables/:id/rotate-qr')).toHaveLength(1));
    expect(fetch.calls('POST /tables/:id/rotate-qr')[0].path).toBe('/tables/t1/rotate-qr');
  });

  test('cancelling the rotate dialog sends nothing', async () => {
    const fetch = mockApi({ ...list, 'POST /tables/:id/rotate-qr': { table: tables[0] } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'QR নতুন করুন T1' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'বাতিল' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fetch.calls('POST /tables/:id/rotate-qr')).toHaveLength(0);
  });

  test('deactivate asks first, then PATCHes isActive:false; an inactive table can be activated', async () => {
    const fetch = mockApi({ ...list, 'PATCH /tables/:id': { table: tables[1] } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'নিষ্ক্রিয় করুন T1' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'নিষ্ক্রিয় করুন' }));
    await waitFor(() => expect(fetch.calls('PATCH /tables/:id')).toHaveLength(1));
    expect(fetch.calls('PATCH /tables/:id')[0].body).toEqual({ isActive: false });
    fireEvent.click(await screen.findByRole('button', { name: 'সক্রিয় করুন T2' }));
    await waitFor(() => expect(fetch.calls('PATCH /tables/:id')).toHaveLength(2));
    expect(fetch.calls('PATCH /tables/:id')[1].body).toEqual({ isActive: true });
  });
});

describe('A3 takeaway link (D98)', () => {
  const link = { id: 'tk1', label: 'টেকঅ্যাওয়ে', kind: 'takeaway', section: null, capacity: 1, isActive: true, qrToken: 'tokTk', qrRotatedAt: null };

  test('with none, the owner can switch it on: one request with the fixed name and the kind, then a confirmation', async () => {
    const fetch = mockApi({ ...list, 'POST /tables': [201, { table: link }] });
    show();
    await screen.findByText('T1');
    fireEvent.click(screen.getByRole('button', { name: 'টেকঅ্যাওয়ে লিংক চালু করুন' }));
    await waitFor(() => expect(fetch.calls('POST /tables')).toHaveLength(1));
    expect(fetch.calls('POST /tables')[0].body).toEqual({ label: 'টেকঅ্যাওয়ে', kind: 'takeaway' });
    expect(await screen.findByText('টেকঅ্যাওয়ে লিংক চালু হয়েছে')).toBeInTheDocument();
  });

  test('once it exists the button is gone, its tile has no seats and no edit, and it can copy its link', async () => {
    mockApi({ 'GET /tables': { items: [...tables, link] }, 'GET /restaurant': { restaurant: { slug: 'demo' } } });
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    show();
    const tile = (await screen.findByText('টেকঅ্যাওয়ে', { selector: 'span' })).closest('li');
    expect(screen.queryByRole('button', { name: 'টেকঅ্যাওয়ে লিংক চালু করুন' })).not.toBeInTheDocument();
    expect(tile).toHaveTextContent('প্রতি অর্ডার আলাদা বিল, টাকা কাউন্টারে');
    expect(tile).not.toHaveTextContent('আসন');
    expect(within(tile).queryByRole('button', { name: /সম্পাদনা|এডিট/ })).not.toBeInTheDocument();
    fireEvent.click(await within(tile).findByRole('button', { name: 'লিংক কপি করুন' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toMatch(/\/r\/demo\/t\/tokTk$/);
    expect(await screen.findByText('লিংক কপি হয়েছে')).toBeInTheDocument();
  });

  test('its seat is not counted in the page summary', async () => {
    mockApi({ 'GET /tables': { items: [...tables, link] } });
    show();
    await screen.findByText('T1');
    expect(screen.getByText(/মোট আসন 10/)).toBeInTheDocument(); // T1 4 + T3 6; the takeaway link adds none
  });
});

describe('A4 QR print page', () => {
  const restaurant = { 'GET /restaurant': { restaurant: { id: 'r1', name: 'ডেমো রেস্টুরেন্ট', slug: 'demo' } } };
  const print = () => renderScreen(<QrPrintPage />, { user: { role: 'manager' } });

  test('one card per ACTIVE table: restaurant, big label, QR of /r/{slug}/t/{token}, instruction', async () => {
    mockApi({ ...list, ...restaurant });
    print();
    const cards = await screen.findAllByRole('listitem');
    expect(cards).toHaveLength(2); // T2 is inactive
    expect(within(cards[0]).getByText('ডেমো রেস্টুরেন্ট')).toBeInTheDocument();
    expect(within(cards[0]).getByText('T1')).toBeInTheDocument();
    expect(within(cards[0]).getByText('স্ক্যান করে অর্ডার করুন')).toBeInTheDocument();
    const img = await within(cards[0]).findByAltText('T1-এর QR কোড');
    const encoded = atob(img.getAttribute('src').split(',')[1]);
    expect(encoded).toBe(`${window.location.origin}/r/demo/t/tok1`);
    expect(img).toHaveAttribute('width');
    expect(img).toHaveAttribute('height');
  });

  test('the "QR opens" line shows a readable stand-in for the token, never a percent-encoded ellipsis', async () => {
    mockApi({ ...list, ...restaurant });
    print();
    const line = await screen.findByText(/QR খুললে যাবে:/);
    expect(line).toHaveTextContent(`${window.location.origin}/r/demo/t/…`);
    expect(line.textContent).not.toMatch(/%E2%80%A6/i);
  });

  test('a link that only opens on this computer (localhost) is flagged before printing; a real domain is not', async () => {
    mockApi({ ...list, ...restaurant });
    const first = print();
    expect(await screen.findByText(/কাস্টমারের ফোনে খুলবে না/)).toBeInTheDocument();
    first.unmount();
    vi.stubEnv('VITE_PUBLIC_APP_URL', 'https://app.example.com/');
    try {
      mockApi({ ...list, ...restaurant });
      print();
      expect(await screen.findByText(/QR খুললে যাবে: https:\/\/app\.example\.com\/r\/demo\/t\/…/)).toBeInTheDocument();
      expect(screen.queryByText(/কাস্টমারের ফোনে খুলবে না/)).not.toBeInTheDocument();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test('Print is enabled once the QR codes exist and calls window.print', async () => {
    mockApi({ ...list, ...restaurant });
    const spy = vi.spyOn(window, 'print').mockImplementation(() => {});
    print();
    const button = await screen.findByRole('button', { name: 'প্রিন্ট' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  test('no active tables: empty state links back to the tables', async () => {
    mockApi({ 'GET /tables': { items: [tables[1]] }, ...restaurant });
    print();
    expect(await screen.findByText('প্রিন্ট করার মতো সক্রিয় টেবিল নেই')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'টেবিলে যান' })).toHaveAttribute('href', '/admin/tables');
  });

  test('error shows Retry', async () => {
    mockApi({ ...list, 'GET /restaurant': apiError(500, 'INTERNAL') });
    print();
    expect(await findPageAlert()).toHaveTextContent('কিছু একটা ভুল হয়েছে');
  });
});
