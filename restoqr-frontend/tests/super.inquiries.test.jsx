import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import InquiriesPage from '../src/features/super/InquiriesPage.jsx';
import { telHref, whatsappHref, firstLine, agoLabel } from '../src/features/super/inquiryLinks.js';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import i18n from '../src/i18n/index.js';

vi.setConfig({ testTimeout: 20000 });
const superadmin = { role: 'superadmin' };
const t = i18n.t.bind(i18n);

const inq = (over = {}) => ({
  id: 'i1',
  name: 'রহিম উদ্দিন',
  phone: '01712345678',
  email: null,
  restaurantName: 'পদ্মাপার',
  message: 'আমরা একটি ডেমো চাই।\nদ্বিতীয় লাইন',
  lang: 'bn',
  status: 'new',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  readAt: null,
  handledAt: null,
  ...over,
});

const COUNTS = { new: 2, read: 1, handled: 0 };

/** A fake inbox: GET filters by ?status, PATCH changes the stored row and answers { inquiry }. */
function inbox(rows, { patch } = {}) {
  const store = rows.map((r) => ({ ...r }));
  const api = mockApi({
    'GET /super/inquiries': (url) => {
      const status = url.searchParams.get('status');
      const items = store.filter((r) => !status || r.status === status);
      const counts = { new: store.filter((r) => r.status === 'new').length, read: store.filter((r) => r.status === 'read').length, handled: store.filter((r) => r.status === 'handled').length };
      return { items, nextCursor: null, counts };
    },
    'PATCH /super/inquiries/:id': (url, init, body) => {
      if (patch) return patch(body);
      const id = url.pathname.split('/').pop();
      const row = store.find((r) => r.id === id);
      row.status = body.status;
      return { inquiry: { ...row } };
    },
  });
  return api;
}

describe('inquiry links', () => {
  test('a Bangladesh number gets its country code for WhatsApp; tel keeps digits and a leading plus only', () => {
    expect(whatsappHref('01712-345678')).toBe('https://wa.me/8801712345678');
    expect(whatsappHref('+880 1712 345678')).toBe('https://wa.me/8801712345678');
    expect(whatsappHref('008801712345678')).toBe('https://wa.me/8801712345678');
    expect(whatsappHref('8801712345678')).toBe('https://wa.me/8801712345678');
    expect(telHref('01712 345678')).toBe('tel:01712345678');
    expect(telHref('+880 1712-345678')).toBe('tel:+8801712345678');
    expect(telHref('0171"><script>')).toBe('tel:0171');
  });

  test('first line skips blank lines; time labels step from minutes to days', () => {
    expect(firstLine('\n\n  হ্যালো  \nদ্বিতীয়')).toBe('হ্যালো');
    const now = Date.now();
    const ago = (s) => new Date(now - s * 1000).toISOString();
    expect(agoLabel(t, ago(10), now)).toBe(t('super.inquiries.ago.now'));
    expect(agoLabel(t, ago(5 * 60), now)).toBe(t('super.inquiries.ago.minutes', { count: 5 }));
    expect(agoLabel(t, ago(3 * 3600), now)).toBe(t('super.inquiries.ago.hours', { count: 3 }));
    expect(agoLabel(t, ago(2 * 86400), now)).toBe(t('super.inquiries.ago.days', { count: 2 }));
  });
});

describe('S4 inquiries', () => {
  test('shows the new messages first with the tab counts; the other tabs filter', async () => {
    inbox([inq(), inq({ id: 'i2', name: 'করিম', status: 'new', restaurantName: null }), inq({ id: 'i3', name: 'সালমা', status: 'read' })]);
    renderScreen(<InquiriesPage />, { user: superadmin });

    expect(await screen.findByRole('button', { name: t('super.inquiries.open', { name: 'রহিম উদ্দিন' }) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t('super.inquiries.open', { name: 'করিম' }) })).toBeInTheDocument();
    expect(screen.queryByText('সালমা')).not.toBeInTheDocument();
    // row: phone, restaurant, first line only, relative time, status chip
    const row = screen.getByRole('button', { name: t('super.inquiries.open', { name: 'রহিম উদ্দিন' }) });
    expect(row).toHaveTextContent('01712345678');
    expect(row).toHaveTextContent('পদ্মাপার');
    expect(row).toHaveTextContent('আমরা একটি ডেমো চাই।');
    expect(row).not.toHaveTextContent('দ্বিতীয় লাইন');
    expect(row).toHaveTextContent(t('super.inquiries.ago.minutes', { count: 5 }));
    expect(row).toHaveTextContent(t('super.inquiries.status.new'));

    const tabs = screen.getByRole('tablist');
    await waitFor(() => expect(within(tabs).getByRole('tab', { name: new RegExp(t('super.inquiries.tab.new')) })).toHaveTextContent('2'));
    expect(within(tabs).getByRole('tab', { name: new RegExp(t('super.inquiries.tab.all')) })).toHaveTextContent('3');

    fireEvent.click(within(tabs).getByRole('tab', { name: new RegExp(t('super.inquiries.tab.read')) }));
    expect(await screen.findByRole('button', { name: t('super.inquiries.open', { name: 'সালমা' }) })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('করিম')).not.toBeInTheDocument());
  });

  test('a lead that came from the site chat carries a quiet "Chat" label (row and dialog); a contact-form message does not (D79)', async () => {
    inbox([inq({ source: 'chat', message: 'Chat started' }), inq({ id: 'i2', name: 'করিম', source: 'contact' }), inq({ id: 'i3', name: 'সালমা' })]);
    renderScreen(<InquiriesPage />, { user: superadmin });
    const chatRow = await screen.findByRole('button', { name: t('super.inquiries.open', { name: 'রহিম উদ্দিন' }) });
    expect(chatRow).toHaveTextContent(t('super.inquiries.source.chat'));
    expect(screen.getByRole('button', { name: t('super.inquiries.open', { name: 'করিম' }) })).not.toHaveTextContent(t('super.inquiries.source.chat'));
    expect(screen.getByRole('button', { name: t('super.inquiries.open', { name: 'সালমা' }) })).not.toHaveTextContent(t('super.inquiries.source.chat'));
    fireEvent.click(chatRow);
    expect(await within(await screen.findByRole('dialog')).findByText(t('super.inquiries.source.chat'))).toBeInTheDocument();
  });

  test('opening a new message shows it whole, marks it read with one PATCH, and offers call and WhatsApp', async () => {
    const api = inbox([inq({ email: 'rahim@example.com', message: '<b>bold</b> <img src=x onerror=alert(1)>\nসেকেন্ড লাইন' })]);
    renderScreen(<InquiriesPage />, { user: superadmin });
    fireEvent.click(await screen.findByRole('button', { name: t('super.inquiries.open', { name: 'রহিম উদ্দিন' }) }));

    const dialog = await screen.findByRole('dialog');
    // plain text: the markup is shown as characters, nothing is injected
    expect(within(dialog).getByText(/<b>bold<\/b>/)).toBeInTheDocument();
    expect(dialog.querySelector('img')).toBeNull();
    expect(dialog.querySelector('b')).toBeNull();
    expect(dialog).toHaveTextContent('rahim@example.com');
    expect(dialog).toHaveTextContent('পদ্মাপার');
    expect(within(dialog).getByRole('link', { name: t('super.inquiries.call') })).toHaveAttribute('href', 'tel:01712345678');
    const wa = within(dialog).getByRole('link', { name: new RegExp(`^${t('super.inquiries.whatsapp')}`) }); // its name ends with "(opens in a new tab)" for screen readers
    expect(wa).toHaveAttribute('href', 'https://wa.me/8801712345678');
    expect(wa).toHaveAttribute('rel', 'noopener noreferrer');

    await waitFor(() => expect(api.calls('PATCH /super/inquiries/:id')).toHaveLength(1));
    expect(api.calls('PATCH /super/inquiries/:id')[0].body).toEqual({ status: 'read' });
    // the dialog follows the new status; "mark read" is no longer offered, "handled" is
    await waitFor(() => expect(within(dialog).getByRole('button', { name: t('super.inquiries.markRead') })).toBeDisabled());

    fireEvent.click(within(dialog).getByRole('button', { name: t('super.inquiries.markHandled') }));
    await waitFor(() => expect(api.calls('PATCH /super/inquiries/:id')).toHaveLength(2));
    expect(api.calls('PATCH /super/inquiries/:id')[1].body).toEqual({ status: 'handled' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: t('super.inquiries.markHandled') })).toBeDisabled());
  });

  test('opening a message that is already read sends nothing', async () => {
    const api = inbox([inq({ id: 'i3', status: 'read' })]);
    renderScreen(<InquiriesPage />, { user: superadmin });
    fireEvent.click(await screen.findByRole('tab', { name: new RegExp(t('super.inquiries.tab.read')) }));
    fireEvent.click(await screen.findByRole('button', { name: t('super.inquiries.open', { name: 'রহিম উদ্দিন' }) }));
    await screen.findByRole('dialog');
    expect(api.calls('PATCH /super/inquiries/:id')).toHaveLength(0);
  });

  test('an empty tab says so; a failed load offers a retry', async () => {
    let fail = true;
    mockApi({
      'GET /super/inquiries': () => (fail ? apiError(500, 'INTERNAL') : { items: [], nextCursor: null, counts: { new: 0, read: 0, handled: 0 } }),
    });
    renderScreen(<InquiriesPage />, { user: superadmin });
    expect(await screen.findByText(t('super.inquiries.errorTitle'))).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(t('super.inquiries.empty'))).toBeInTheDocument();
  });

  test('the nav carries the number of new messages', async () => {
    inbox([inq(), inq({ id: 'i2', name: 'করিম' })]);
    renderScreen(<InquiriesPage />, { user: superadmin });
    const badge = await screen.findByTestId('inquiry-badge');
    expect(badge).toHaveTextContent('2');
    expect(screen.getByRole('link', { name: new RegExp(t('super.nav.inquiries')) })).toHaveAttribute('href', '/super/inquiries');
  });

  test('"show more" loads the next page with its cursor', async () => {
    const api = mockApi({
      'GET /super/inquiries': (url) =>
        url.searchParams.get('cursor')
          ? { items: [inq({ id: 'i9', name: 'দ্বিতীয় পাতা' })], nextCursor: null, counts: COUNTS }
          : { items: [inq()], nextCursor: 'c1', counts: COUNTS },
    });
    renderScreen(<InquiriesPage />, { user: superadmin });
    fireEvent.click(await screen.findByRole('button', { name: t('super.inquiries.more') }));
    expect(await screen.findByRole('button', { name: t('super.inquiries.open', { name: 'দ্বিতীয় পাতা' }) })).toBeInTheDocument();
    expect(api.calls('GET /super/inquiries').some((c) => c.query.cursor === 'c1')).toBe(true);
  });
});
