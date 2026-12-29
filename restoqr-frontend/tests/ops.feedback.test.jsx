import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import FeedbackPage from '../src/features/admin/ops/FeedbackPage.jsx';
import { renderScreen, mockApi } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });

const row = (id, rating, comment, extra = {}) => ({ id, orderId: `o${id}`, orderNo: Number(id), tableLabel: '5', rating, comment, createdAt: '2026-12-28T10:00:00.000Z', ...extra });
const SUMMARY = { count: 4, average: 4.25, stars: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 } };
const show = () => renderScreen(<FeedbackPage />, { user: { role: 'owner' } });

describe('A13 guest feedback', () => {
  test('shows the average, the five bars as text and the newest ratings with their words, order and table', async () => {
    mockApi({
      'GET /feedback/summary': { summary: SUMMARY },
      'GET /feedback': { items: [row('4', 5, 'দারুণ খাবার'), row('3', 3, null, { tableLabel: null })], nextCursor: null },
    });
    show();
    expect(await screen.findByText('দারুণ খাবার')).toBeInTheDocument();
    expect(screen.getByText('4.3')).toBeInTheDocument(); // one decimal
    expect(screen.getByRole('img', { name: '৫-এর মধ্যে 4.3' })).toBeInTheDocument();
    expect(screen.getByText('মোট 4টি মতামত')).toBeInTheDocument();
    expect(screen.getByText('কিছু লেখেননি')).toBeInTheDocument(); // a rating without words is still a rating
    expect(screen.getByText('অর্ডার #4 · টেবিল 5')).toBeInTheDocument();
    expect(screen.getByText('অর্ডার #3 · টেবিল —')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: '৫-এর মধ্যে 5' })).toHaveLength(1); // one 5-star row
  });

  test('a restaurant with no ratings gets an empty state and no empty chart', async () => {
    mockApi({ 'GET /feedback/summary': { summary: { count: 0, average: null, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } }, 'GET /feedback': { items: [], nextCursor: null } });
    show();
    expect(await screen.findByText('এখনো কোনো মতামত আসেনি')).toBeInTheDocument();
    expect(screen.queryByText(/মোট \d+টি/)).not.toBeInTheDocument();
  });

  test('"more" loads the next page with the cursor', async () => {
    const fetch = mockApi({
      'GET /feedback/summary': { summary: SUMMARY },
      'GET /feedback': (url) => (url.searchParams.get('cursor') ? { items: [row('1', 4, 'পরের পাতা')], nextCursor: null } : { items: [row('2', 5, 'প্রথম পাতা')], nextCursor: '2' }),
    });
    show();
    await screen.findByText('প্রথম পাতা');
    fireEvent.click(screen.getByRole('button', { name: 'আরও দেখুন' }));
    expect(await screen.findByText('পরের পাতা')).toBeInTheDocument();
    expect(fetch.calls('GET /feedback').map((c) => c.query.cursor)).toEqual([undefined, '2']);
  });

  test('a failed list shows the error with Retry, and the summary stays out of the way', async () => {
    mockApi({ 'GET /feedback/summary': { summary: SUMMARY }, 'GET /feedback': [500, { error: { code: 'INTERNAL', message: 'x' } }] });
    show();
    expect(await screen.findByRole('button', { name: /আবার চেষ্টা/ })).toBeInTheDocument();
    await waitFor(() => expect(within(document.body).queryByText('কিছু লেখেননি')).not.toBeInTheDocument());
  });
});
