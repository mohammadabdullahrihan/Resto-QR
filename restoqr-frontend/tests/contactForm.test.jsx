import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { mockApi, apiError } from './helpers/render.jsx';
import { MotionRoot } from '../src/components/motion/index.js';
import { validateContact } from '../src/features/marketing/contactRules.js';
import { useAuthStore } from '../src/stores/authStore.js';

// D43 (docs/02 §4.0 H6): the contact form on /contact. POST /public/contact with no sign-in; the same limits as the server; the trap field stays
// empty; a failed send keeps what the person wrote.
vi.setConfig({ testTimeout: 20000 });

// The contact number is read when the module loads: these tests run with none configured, whatever the developer's .env says.
vi.stubEnv('VITE_CONTACT_PHONE', '');
const { default: ContactForm } = await import('../src/features/marketing/ContactForm.jsx');

const show = () =>
  render(
    <MemoryRouter>
      <MotionRoot>
        <ContactForm />
      </MotionRoot>
    </MemoryRouter>,
  );
const field = (name) => screen.getByLabelText(new RegExp(`^${name}`));
const type = (name, value) => fireEvent.change(field(name), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'বার্তা পাঠান' }));
const MESSAGE = 'আমার রেস্টুরেন্টে RestoQR চালু করতে চাই।';
function fillValid() {
  type('আপনার নাম', 'রহিম উদ্দিন');
  type('ফোন নম্বর', '+880 1700-000000');
  type('বার্তা', MESSAGE);
}

afterAll(() => vi.unstubAllEnvs());
afterEach(() => {
  localStorage.removeItem('lang');
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
});

describe('validateContact (the server\'s limits)', () => {
  const ok = { name: 'রহিম', phone: '01700000000', email: '', restaurantName: '', message: '1234567890', website: '' };
  test('a minimal valid form has no problems', () => expect(validateContact(ok)).toEqual({}));
  test.each([
    [{ name: 'র' }, 'name', 'name'],
    [{ name: 'র'.repeat(81) }, 'name', 'nameLong'],
    [{ phone: '1234567' }, 'phone', 'phone'],
    [{ phone: '1'.repeat(16) }, 'phone', 'phone'],
    [{ phone: 'কল করুন' }, 'phone', 'phone'],
    [{ email: 'not-an-email' }, 'email', 'email'],
    [{ email: `${'a'.repeat(120)}@x.com` }, 'email', 'emailLong'],
    [{ restaurantName: 'র'.repeat(81) }, 'restaurantName', 'restaurantLong'],
    [{ message: '123456789' }, 'message', 'messageShort'],
    [{ message: 'ক'.repeat(1001) }, 'message', 'messageLong'],
  ])('%j -> %s: %s', (change, fieldName, key) => expect(validateContact({ ...ok, ...change })[fieldName]).toBe(key));
  test('the phone may use spaces, + - and brackets; email and restaurant name are optional', () => {
    expect(validateContact({ ...ok, phone: '+88 (017) 0000-0000' })).toEqual({});
    expect(validateContact({ ...ok, email: 'a@b.co', restaurantName: 'পদ্মাপাড় ভোজনালয়' })).toEqual({});
  });
});

describe('the contact form', () => {
  test('sending it empty shows what is wrong in words, puts focus on the first problem and sends nothing', () => {
    const api = mockApi({});
    show();
    submit();
    expect(api).not.toHaveBeenCalled();
    expect(screen.getByText('নাম লিখুন, কমপক্ষে 2 অক্ষর')).toBeInTheDocument();
    expect(screen.getByText(/ফোন নম্বর ঠিক নয়/)).toBeInTheDocument();
    expect(screen.getByText('বার্তা কমপক্ষে 10 অক্ষরের হতে হবে')).toBeInTheDocument();
    expect(field('আপনার নাম')).toHaveAttribute('aria-invalid', 'true');
    expect(field('আপনার নাম')).toHaveFocus();
    // Optional fields do not complain when empty.
    expect(screen.queryByText('ইমেইল ঠিক নয়')).toBeNull();
  });

  test('a field is checked when the person leaves it, and the message has a live character count', () => {
    mockApi({});
    show();
    expect(screen.getByText('0/1000')).toBeInTheDocument();
    fireEvent.blur(field('ফোন নম্বর'));
    expect(screen.getByText(/ফোন নম্বর ঠিক নয়/)).toBeInTheDocument();
    type('ফোন নম্বর', '01700000000');
    expect(screen.queryByText(/ফোন নম্বর ঠিক নয়/)).toBeNull();
    type('বার্তা', 'ক'.repeat(1001));
    expect(screen.getByText('1001/1000')).toHaveClass('text-danger');
    fireEvent.blur(field('বার্তা'));
    expect(screen.getByText('বার্তা 1000 অক্ষরের মধ্যে লিখুন')).toBeInTheDocument();
  });

  test('inputs are 48 px tall and every field has a visible label; the required ones are marked for screen readers', () => {
    mockApi({});
    show();
    for (const name of ['আপনার নাম', 'ফোন নম্বর', 'রেস্টুরেন্টের নাম', 'ইমেইল']) expect(field(name)).toHaveClass('h-12');
    expect(field('আপনার নাম')).toHaveAttribute('aria-required', 'true');
    expect(field('ফোন নম্বর')).toHaveAttribute('aria-required', 'true');
    expect(field('বার্তা')).toHaveAttribute('aria-required', 'true');
    expect(field('ইমেইল')).not.toHaveAttribute('aria-required');
    expect(screen.getByLabelText(/ইমেইল \(ঐচ্ছিক\)/)).toBeInTheDocument();
    expect(screen.getByText(/শুধু আমরা দেখি; সম্পন্ন হওয়ার 12 মাস পর মুছে ফেলা হয়/)).toBeInTheDocument(); // the retention line
  });

  test('a valid form is sent once, with no sign-in, and is replaced by a thank-you', async () => {
    const api = mockApi({ 'POST /public/contact': [201, { received: true }] });
    show();
    fillValid();
    submit();
    expect(await screen.findByRole('heading', { name: 'ধন্যবাদ, আমরা শিগগির যোগাযোগ করব' })).toBeInTheDocument();
    expect(screen.queryByRole('form')).toBeNull();
    expect(api).toHaveBeenCalledTimes(1); // and no refresh-token call
    const [url, init] = api.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/public\/contact$/);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ name: 'রহিম উদ্দিন', phone: '+880 1700-000000', message: MESSAGE, lang: 'bn', website: '' });
    expect(screen.getByRole('heading', { name: /ধন্যবাদ/ })).toHaveFocus();
  });

  test('optional fields are sent only when filled, and the UI language is sent', async () => {
    localStorage.setItem('lang', 'en');
    const { setLanguage } = await import('../src/i18n/index.js');
    await setLanguage('en');
    const api = mockApi({ 'POST /public/contact': [201, { received: true }] });
    show();
    type('Your name', 'Rahim');
    type('Phone number', '01700000000');
    type('Restaurant name', 'Padmapar');
    type('Email', 'rahim@example.org');
    type('Message', 'Please call me about RestoQR.');
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByRole('heading', { name: /Thank you/ })).toBeInTheDocument();
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ name: 'Rahim', phone: '01700000000', email: 'rahim@example.org', restaurantName: 'Padmapar', message: 'Please call me about RestoQR.', lang: 'en', website: '' });
    await setLanguage('bn');
  });

  test('the trap field is off-screen, hidden from assistive tech, out of the tab order, not autofilled, and stays empty', async () => {
    const api = mockApi({ 'POST /public/contact': [201, { received: true }] });
    const { container } = show();
    const trap = container.querySelector('input[name="website"]');
    expect(trap).toBeTruthy();
    expect(trap.closest('[aria-hidden="true"]')).toHaveClass('sr-only');
    expect(trap).toHaveAttribute('tabindex', '-1');
    expect(trap).toHaveAttribute('autocomplete', 'off');
    expect(trap).toHaveValue('');
    expect(screen.queryByLabelText(/website/i)).toBeNull(); // not reachable by label either
    fillValid();
    submit();
    await screen.findByRole('heading', { name: /ধন্যবাদ/ });
    expect(JSON.parse(api.mock.calls[0][1].body).website).toBe('');
  });

  test('no phone buttons in the thank-you when no number is configured; "write another" brings the form back empty', async () => {
    mockApi({ 'POST /public/contact': [201, { received: true }] });
    show();
    fillValid();
    submit();
    await screen.findByRole('heading', { name: /ধন্যবাদ/ });
    expect(screen.queryByRole('link', { name: /ফোন করুন|WhatsApp/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'আরেকটি বার্তা লিখুন' }));
    expect(field('আপনার নাম')).toHaveValue('');
  });

  test('while it is sending the button is busy and a second tap sends nothing more', async () => {
    let release;
    const api = mockApi({ 'POST /public/contact': () => new Promise((resolve) => (release = () => resolve([201, { received: true }]))) });
    show();
    fillValid();
    submit();
    const busy = await screen.findByRole('button', { name: 'লোড হচ্ছে…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.submit(busy.closest('form'));
    expect(api).toHaveBeenCalledTimes(1);
    release();
    await screen.findByRole('heading', { name: /ধন্যবাদ/ });
  });

  test('too many messages (429): the friendly retry message, and everything written is still there', async () => {
    mockApi({ 'POST /public/contact': apiError(429, 'RATE_LIMITED') });
    show();
    fillValid();
    submit();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('কিছুক্ষণ পরে আবার চেষ্টা করুন');
    expect(alert).toHaveTextContent('আপনার লেখা রাখা আছে');
    expect(field('আপনার নাম')).toHaveValue('রহিম উদ্দিন');
    expect(field('ফোন নম্বর')).toHaveValue('+880 1700-000000');
    expect(field('বার্তা')).toHaveValue(MESSAGE);
    expect(screen.getByRole('button', { name: 'বার্তা পাঠান' })).not.toHaveAttribute('aria-busy');
  });

  test('a network error keeps the text and a second try can succeed', async () => {
    let n = 0;
    const api = mockApi({
      'POST /public/contact': () => {
        n += 1;
        if (n === 1) throw new TypeError('Failed to fetch');
        return [201, { received: true }];
      },
    });
    show();
    fillValid();
    submit();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ইন্টারনেট সংযোগ নেই');
    expect(alert).toHaveTextContent('আপনার লেখা রাখা আছে');
    expect(field('বার্তা')).toHaveValue(MESSAGE);
    submit();
    expect(await screen.findByRole('heading', { name: /ধন্যবাদ/ })).toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(2);
  });

  test('a 400 from the server is shown on the field it names, in the visitor\'s language, with the text kept', async () => {
    mockApi({ 'POST /public/contact': apiError(400, 'VALIDATION_ERROR', [{ path: 'phone', message: 'Invalid' }]) });
    show();
    fillValid();
    submit();
    await waitFor(() => expect(field('ফোন নম্বর')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('এই ঘরের তথ্য ঠিক নয়, আবার দেখুন')).toBeInTheDocument();
    expect(screen.queryByText('Invalid')).toBeNull(); // never the server's English
    await waitFor(() => expect(field('ফোন নম্বর')).toHaveFocus());
    expect(field('বার্তা')).toHaveValue(MESSAGE);
    type('ফোন নম্বর', '01800000000'); // editing the field clears its server error
    expect(field('ফোন নম্বর')).not.toHaveAttribute('aria-invalid');
  });
});
