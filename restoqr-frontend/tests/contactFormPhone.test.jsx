import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { mockApi } from './helpers/render.jsx';
import { MotionRoot } from '../src/components/motion/index.js';

// D43: with VITE_CONTACT_PHONE set, the thank-you panel offers the phone and WhatsApp buttons. The number is read when the module loads, so this
// case has its own file (the other contact tests run with no number configured).
vi.stubEnv('VITE_CONTACT_PHONE', '+880 1700-000000');
const { default: ContactForm } = await import('../src/features/marketing/ContactForm.jsx');

afterAll(() => vi.unstubAllEnvs());

test('the success panel offers phone and WhatsApp, pointing at the configured number', async () => {
  mockApi({ 'POST /public/contact': [201, { received: true }] });
  render(
    <MemoryRouter>
      <MotionRoot>
        <ContactForm />
      </MotionRoot>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText(/^আপনার নাম/), { target: { value: 'রহিম উদ্দিন' } });
  fireEvent.change(screen.getByLabelText(/^ফোন নম্বর/), { target: { value: '01700000000' } });
  fireEvent.change(screen.getByLabelText(/^বার্তা/), { target: { value: 'আমার রেস্টুরেন্টে RestoQR চালু করতে চাই।' } });
  fireEvent.click(screen.getByRole('button', { name: 'বার্তা পাঠান' }));
  const panel = (await screen.findByRole('heading', { name: /ধন্যবাদ/ })).parentElement;
  expect(within(panel).getByRole('link', { name: /ফোন করুন/ })).toHaveAttribute('href', 'tel:+8801700000000');
  expect(within(panel).getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/8801700000000');
});
