import { fireEvent, screen, within } from '@testing-library/react';
import { renderScreen, mockApi } from './helpers/render.jsx';

// D79: without VITE_CONTACT_PHONE the chat still works (chips, typed questions) but shows no WhatsApp and no call action, and a failed answer
// points to the contact page instead.
vi.setConfig({ testTimeout: 20000 });
vi.stubEnv('VITE_CONTACT_PHONE', '');
const { default: ChatWidget } = await import('../src/features/chat/ChatWidget.jsx');

afterAll(() => vi.unstubAllEnvs());
beforeEach(() => sessionStorage.clear());

test('no WhatsApp or call anywhere; the fallback links to the contact page', async () => {
  mockApi({
    'GET /public/offer': { offer: null, serverNow: new Date().toISOString() },
    'POST /public/chat/start': { chatToken: 'tok-1' },
    'POST /public/chat/message': { unavailable: true },
  });
  renderScreen(<ChatWidget />);
  fireEvent.click(await screen.findByRole('button', { name: 'চ্যাট খুলুন' }));
  const dialog = await screen.findByRole('dialog', { name: 'RestoQR সহায়ক' });
  expect(within(dialog).queryByRole('group', { name: 'প্রতিনিধির সাথে যোগাযোগ' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('নাম'), { target: { value: 'রহিম উদ্দিন' } });
  fireEvent.change(screen.getByLabelText('ফোন'), { target: { value: '01712345678' } });
  fireEvent.click(screen.getByRole('button', { name: 'শুরু করুন' }));
  await screen.findByRole('log');
  expect(screen.queryByText(/নিচের বোতামে প্রতিনিধির সাথে/)).not.toBeInTheDocument(); // the greeting does not promise a person it cannot show
  const box = screen.getByLabelText('আপনার প্রশ্ন');
  fireEvent.change(box, { target: { value: 'দাম কত?' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  const log = screen.getByRole('log');
  expect(await within(log).findByText(/যোগাযোগ পাতায় লিখে জানান/)).toBeInTheDocument();
  expect(within(log).getByRole('link', { name: 'যোগাযোগ পাতায় যান' })).toHaveAttribute('href', '/contact');
  expect(dialog.querySelector('a[href^="https://wa.me"], a[href^="tel:"]')).toBeNull();
});
