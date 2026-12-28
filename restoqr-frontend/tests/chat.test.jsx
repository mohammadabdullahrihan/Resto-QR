import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';

// The site chat (docs/02 §4.0 H11, D79): launcher and dialog, the start form, quick-question chips answered from fixed text with no API call,
// a typed question sent with the token and answered as plain text, and every failure ending in the same hand-off with a WhatsApp link.
// The contact number is read when the module loads, so these tests run with one set; tests/chat.noContact.test.jsx runs without.
vi.setConfig({ testTimeout: 20000 });
vi.stubEnv('VITE_CONTACT_PHONE', '8801700000000');
const { default: ChatWidget } = await import('../src/features/chat/ChatWidget.jsx');

afterAll(() => vi.unstubAllEnvs());
beforeEach(() => sessionStorage.clear());

const NO_OFFER = { offer: null, serverNow: new Date().toISOString() };
const OFFER = {
  offer: { regularPaisa: 199900, offerPaisa: 149900, savePaisa: 50000, percentOff: 25, endsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(), labelBn: null, labelEn: null },
  serverNow: new Date().toISOString(),
};
const api = (routes = {}) =>
  mockApi({ 'GET /public/offer': NO_OFFER, 'POST /public/chat/start': { chatToken: 'tok-1' }, 'POST /public/chat/message': { reply: 'উত্তর' }, ...routes });

const launcher = () => screen.findByRole('button', { name: 'চ্যাট খুলুন' });
async function openChat() {
  fireEvent.click(await launcher());
  return screen.findByRole('dialog', { name: 'RestoQR সহায়ক' });
}
async function startChat(name = 'রহিম উদ্দিন', phone = '01712345678') {
  fireEvent.change(screen.getByLabelText('নাম'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('ফোন'), { target: { value: phone } });
  fireEvent.click(screen.getByRole('button', { name: 'শুরু করুন' }));
  return screen.findByRole('log');
}
const composer = () => screen.getByLabelText('আপনার প্রশ্ন');
const ask = (text) => {
  fireEvent.change(composer(), { target: { value: text } });
  fireEvent.keyDown(composer(), { key: 'Enter' });
};

describe('launcher and dialog', () => {
  test('the button has a name and aria-expanded; it opens a labelled dialog and focus moves in', async () => {
    api();
    renderScreen(<ChatWidget />);
    const button = await launcher();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    const dialog = await openChat();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('স্বয়ংক্রিয় সহায়ক · সাধারণত সাথে সাথে উত্তর দেয়')).toBeInTheDocument(); // it says plainly that it is automated
    expect(dialog).toContainElement(document.activeElement);
    expect(screen.getByRole('button', { name: 'চ্যাট বন্ধ করুন', expanded: true })).toBeInTheDocument();
  });

  test('Esc closes it and focus goes back to the launcher', async () => {
    api();
    renderScreen(<ChatWidget />);
    await openChat();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await launcher()).toHaveFocus();
  });

  test('Tab stays inside the dialog', async () => {
    api();
    renderScreen(<ChatWidget />);
    const dialog = await openChat();
    const last = within(dialog).getByRole('link', { name: /কল করুন/ });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(dialog).toContainElement(document.activeElement);
    expect(document.activeElement).not.toBe(last);
  });
});

describe('the start form', () => {
  test('empty or wrong values show messages and call nothing', async () => {
    const fetch = api();
    renderScreen(<ChatWidget />);
    await openChat();
    fireEvent.click(screen.getByRole('button', { name: 'শুরু করুন' }));
    expect(await screen.findByText('নাম লিখুন, কমপক্ষে 2 অক্ষর')).toBeInTheDocument();
    expect(screen.getByText('ফোন নম্বর ঠিক নয়, 8 থেকে 15টা সংখ্যা লিখুন')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('ফোন'), { target: { value: '12345' } });
    expect(screen.getByText('ফোন নম্বর ঠিক নয়, 8 থেকে 15টা সংখ্যা লিখুন')).toBeInTheDocument();
    expect(fetch.calls('POST /public/chat/start')).toHaveLength(0);
  });

  test('a valid form posts name, phone, language and an empty trap, keeps the token for this tab and greets by first name', async () => {
    const fetch = api();
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    expect(fetch.calls('POST /public/chat/start')[0].body).toEqual({ name: 'রহিম উদ্দিন', phone: '01712345678', lang: 'bn', website: '' });
    expect(JSON.parse(sessionStorage.getItem('restoqr.chat'))).toEqual({ name: 'রহিম উদ্দিন', phone: '01712345678', chatToken: 'tok-1' });
    expect(localStorage.getItem('restoqr.chat')).toBeNull(); // never localStorage
    expect(within(screen.getByRole('log')).getByText(/হ্যালো রহিম/)).toBeInTheDocument();
    expect(within(screen.getByRole('log')).getByRole('button', { name: 'দাম ও অফার' })).toBeInTheDocument();
  });

  test('a server error shows a calm message, never the raw code', async () => {
    api({ 'POST /public/chat/start': apiError(429, 'RATE_LIMITED') });
    renderScreen(<ChatWidget />);
    await openChat();
    fireEvent.change(screen.getByLabelText('নাম'), { target: { value: 'রহিম' } });
    fireEvent.change(screen.getByLabelText('ফোন'), { target: { value: '01712345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'শুরু করুন' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toMatch(/RATE_LIMITED/);
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
  });

  test('a tab that already has a chat token goes straight to the conversation', async () => {
    api();
    sessionStorage.setItem('restoqr.chat', JSON.stringify({ name: 'করিম হাসান', phone: '01800000000', chatToken: 'tok-9' }));
    renderScreen(<ChatWidget />);
    await openChat();
    expect(screen.getByRole('log')).toBeInTheDocument();
    expect(screen.getByText(/হ্যালো করিম/)).toBeInTheDocument();
  });
});

describe('quick questions', () => {
  test('a chip shows the question and a fixed answer with no API call', async () => {
    const fetch = api();
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.click(within(screen.getByRole('log')).getByRole('button', { name: 'সেটআপ ফি' }));
    expect(await screen.findByText(/সেটআপ একবারের ফি, প্রতি রেস্টুরেন্ট ৳5,000/)).toBeInTheDocument();
    expect(within(screen.getByRole('log')).getByText('সেটআপ ফি')).toBeInTheDocument(); // the question as the visitor's bubble
    expect(fetch.calls('POST /public/chat/message')).toHaveLength(0);
    // the questions stay reachable in a compact row
    const dock = screen.getByRole('button', { name: 'প্রশ্নগুলো' });
    expect(dock).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(dock);
    expect(screen.getByRole('button', { name: 'ডেটা ও প্রাইভেসি' })).toBeInTheDocument();
  });

  test('the price answer quotes the running offer with the regular price struck through', async () => {
    api({ 'GET /public/offer': OFFER });
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.click(await within(screen.getByRole('log')).findByRole('button', { name: 'দাম ও অফার' }));
    const now = await screen.findByText('৳1,499');
    expect(now).toBeInTheDocument();
    expect(screen.getByText('৳1,999').closest('s')).not.toBeNull();
    expect(screen.getByText(/অফার শেষ হলে দাম আবার সাধারণ দামে ফিরবে/)).toBeInTheDocument();
  });

  test('without an offer the price answer shows the regular price and no strike', async () => {
    api();
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.click(within(screen.getByRole('log')).getByRole('button', { name: 'দাম ও অফার' }));
    expect(await screen.findByText('৳1,999')).toBeInTheDocument();
    expect(screen.getByText('৳1,999').closest('s')).toBeNull();
  });

  test('the outlet answer takes its package tiers from lib/pricing', async () => {
    api();
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.click(within(screen.getByRole('log')).getByRole('button', { name: 'একাধিক আউটলেট' }));
    expect(await screen.findByText('4টি বা বেশি আউটলেট: 10% ছাড়')).toBeInTheDocument();
    expect(screen.getByText('6টি বা বেশি আউটলেট: 15% ছাড়')).toBeInTheDocument();
    expect(screen.getByText('11টি বা বেশি আউটলেট: 20% ছাড়')).toBeInTheDocument();
  });
});

describe('a typed question', () => {
  test('goes to the API with the token, the language and the earlier turns; the reply is plain text', async () => {
    const fetch = api({ 'POST /public/chat/message': { reply: 'ওয়েটার যাচাই করেন।\n<b>না</b>' } });
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.click(within(screen.getByRole('log')).getByRole('button', { name: 'সেটআপ ফি' }));
    await screen.findByText(/সেটআপ একবারের ফি/);
    ask('অর্ডার ভুল হলে কী হয়?');
    const reply = await screen.findByText(/ওয়েটার যাচাই করেন/);
    expect(reply.textContent).toContain('<b>না</b>'); // shown as typed, never parsed as HTML
    expect(reply.querySelector('b')).toBeNull();
    const [{ body }] = fetch.calls('POST /public/chat/message');
    expect(body).toMatchObject({ chatToken: 'tok-1', message: 'অর্ডার ভুল হলে কী হয়?', lang: 'bn' });
    expect(body.history.map((h) => h.role)).toEqual(['user', 'assistant']); // the chip and its answer; never the greeting
    expect(body.history.length).toBeLessThanOrEqual(6);
    expect(body).not.toHaveProperty('name'); // the bot never receives the visitor's name or phone
    expect(JSON.stringify(body)).not.toContain('01712345678');
    expect(composer()).toHaveValue('');
  });

  test('Shift+Enter is a new line and does not send; a one-character question cannot be sent', async () => {
    const fetch = api();
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.change(composer(), { target: { value: 'প' } });
    expect(screen.getByRole('button', { name: 'প্রশ্ন পাঠান' })).toBeDisabled();
    fireEvent.change(composer(), { target: { value: 'দাম কত' } });
    fireEvent.keyDown(composer(), { key: 'Enter', shiftKey: true });
    expect(fetch.calls('POST /public/chat/message')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'প্রশ্ন পাঠান' }));
    await screen.findByText('উত্তর');
    expect(fetch.calls('POST /public/chat/message')).toHaveLength(1);
  });

  test('the character counter appears from 400 characters', async () => {
    api();
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    fireEvent.change(composer(), { target: { value: 'ক'.repeat(399) } });
    expect(screen.queryByText('399/500')).not.toBeInTheDocument();
    fireEvent.change(composer(), { target: { value: 'ক'.repeat(412) } });
    expect(screen.getByText('412/500')).toBeInTheDocument();
  });

  test.each([
    ['unavailable', { 'POST /public/chat/message': { unavailable: true } }],
    ['rate limited', { 'POST /public/chat/message': apiError(429, 'RATE_LIMITED') }],
    ['server error', { 'POST /public/chat/message': apiError(500, 'INTERNAL') }],
    [
      'offline',
      {
        'POST /public/chat/message': () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ],
  ])('%s: the fixed hand-off with the WhatsApp link, the question prefilled, and no raw error', async (_name, routes) => {
    api(routes);
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    ask('আপনাদের দাম কত?');
    const log = screen.getByRole('log');
    expect(await within(log).findByText(/এই মুহূর্তে সহায়ক উত্তর দিতে পারছে না, প্রতিনিধির সাথে কথা বলুন/)).toBeInTheDocument();
    const wa = within(log).getByRole('link', { name: /প্রতিনিধির সাথে কথা বলুন/ });
    expect(wa).toHaveAttribute('href', `https://wa.me/8801700000000?text=${encodeURIComponent('আপনাদের দাম কত?')}`);
    expect(wa).toHaveAttribute('target', '_blank');
    expect(wa).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(log.textContent).not.toMatch(/RATE_LIMITED|INTERNAL|NETWORK|Failed to fetch/);
  });

  test('an expired token (401) brings the start form back with the name and phone, and gives the question back', async () => {
    const fetch = api({ 'POST /public/chat/message': apiError(401, 'UNAUTHORIZED') });
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    ask('দাম কত?');
    expect(await screen.findByText(/চ্যাটের মেয়াদ শেষ হয়েছে/)).toBeInTheDocument();
    expect(screen.getByLabelText('নাম')).toHaveValue('রহিম উদ্দিন');
    expect(screen.getByLabelText('ফোন')).toHaveValue('01712345678');
    expect(JSON.parse(sessionStorage.getItem('restoqr.chat')).chatToken).toBeNull();
    expect(screen.queryByText(/এই মুহূর্তে সহায়ক/)).not.toBeInTheDocument(); // not shown as a failure
    // starting again returns to the conversation with the typed text in the box
    fireEvent.click(screen.getByRole('button', { name: 'শুরু করুন' }));
    await screen.findByRole('log');
    expect(composer()).toHaveValue('দাম কত?');
    expect(fetch.calls('POST /public/chat/start')).toHaveLength(2);
  });

  test('the human actions row is always there: WhatsApp with the typed question, and a phone call', async () => {
    api();
    renderScreen(<ChatWidget />);
    const dialog = await openChat();
    expect(within(dialog).getByRole('link', { name: /কল করুন/ })).toHaveAttribute('href', 'tel:+8801700000000'); // on the start form too
    await startChat();
    fireEvent.change(composer(), { target: { value: 'ডেমো চাই' } });
    expect(within(screen.getByRole('group', { name: 'প্রতিনিধির সাথে যোগাযোগ' })).getByRole('link', { name: /প্রতিনিধির সাথে কথা বলুন/ })).toHaveAttribute(
      'href',
      `https://wa.me/8801700000000?text=${encodeURIComponent('ডেমো চাই')}`,
    );
  });
});

describe('the unread dot', () => {
  test('an answer that lands while the panel is closed shows in the button name', async () => {
    api({ 'POST /public/chat/message': async () => {
      await new Promise((r) => setTimeout(r, 50));
      return { reply: 'দেরিতে আসা উত্তর' };
    } });
    renderScreen(<ChatWidget />);
    await openChat();
    await startChat();
    ask('দাম কত?');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByRole('button', { name: 'চ্যাট খুলুন, নতুন উত্তর আছে' })).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'চ্যাট খুলুন, নতুন উত্তর আছে' })));
    expect(await screen.findByText('দেরিতে আসা উত্তর')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'চ্যাট খুলুন, নতুন উত্তর আছে' })).not.toBeInTheDocument();
  });
});
