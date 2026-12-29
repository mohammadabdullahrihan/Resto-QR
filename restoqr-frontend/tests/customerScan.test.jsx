import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import '../src/i18n/index.js';
import { loadAreas } from '../src/i18n/index.js';
import ScanPage from '../src/features/customer/ScanPage.jsx';
import InstallCard from '../src/features/customer/InstallCard.jsx';
import { mockApi } from './helpers/render.jsx';
import { BASE, QR, SLUG, TOKEN as SESSION_TOKEN, entryBody, renderCustomer, resetCustomer } from './customerHarness.jsx';

// D99: the installed guest app opens here. The camera and the browser's QR reader are replaced by fakes; nothing is uploaded.
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';
const reads = vi.hoisted(() => ({ queue: [] }));

class FakeDetector {
  detect = async () => reads.queue.shift() ?? [];
}

const track = { stop: vi.fn() };
const getUserMedia = vi.fn();

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const renderScan = () =>
  render(
    <MemoryRouter initialEntries={['/r/scan']}>
      <Routes>
        <Route path="/r/scan" element={<ScanPage />} />
        <Route path="/r/:slug/t/:token" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeAll(() => loadAreas('customerScan'));
beforeEach(() => {
  reads.queue = [];
  track.stop.mockClear();
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track] });
  window.BarcodeDetector = FakeDetector;
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  delete window.rqInstall;
  localStorage.clear();
});
afterEach(() => {
  delete window.BarcodeDetector;
});

describe('the scan screen', () => {
  test('nothing starts until the guest taps the button, then the table QR opens its menu and the camera is released', async () => {
    reads.queue.push([{ rawValue: `https://app.test/r/demo/t/${TOKEN}` }]);
    renderScan();
    expect(getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /ক্যামেরা চালু করুন/ }));
    expect(await screen.findByTestId('where')).toHaveTextContent(`/r/demo/t/${TOKEN}`);
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    expect(track.stop).toHaveBeenCalled();
  });

  test('a code that is not ours is named as such and scanning goes on', async () => {
    reads.queue.push([{ rawValue: 'https://example.com/menu.pdf' }], [{ rawValue: `https://app.test/r/demo/t/${TOKEN}` }]);
    renderScan();
    fireEvent.click(screen.getByRole('button', { name: /ক্যামেরা চালু করুন/ }));
    expect(await screen.findByText(/এটা RestoQR টেবিলের QR না/)).toBeInTheDocument();
    expect(await screen.findByTestId('where', undefined, { timeout: 2000 })).toHaveTextContent(`/r/demo/t/${TOKEN}`);
  });

  test('a refused camera permission says how to fix it and offers another try', async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    renderScan();
    fireEvent.click(screen.getByRole('button', { name: /ক্যামেরা চালু করুন/ }));
    expect(await screen.findByText(/ক্যামেরার অনুমতি দেওয়া হয়নি/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ })).toBeInTheDocument();
  });

  test('a phone without the browser reader (iPhone Safari) is sent to its camera app, with no camera button', () => {
    delete window.BarcodeDetector;
    renderScan();
    expect(screen.getByText(/ফোনের ক্যামেরা অ্যাপ দিয়ে টেবিলের QR স্ক্যান করুন/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ক্যামেরা চালু করুন/ })).not.toBeInTheDocument();
  });

  test('leaving the screen turns the camera off', async () => {
    const { unmount } = renderScan();
    fireEvent.click(screen.getByRole('button', { name: /ক্যামেরা চালু করুন/ }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await screen.findByText(/চৌকোনা ঘরের ভেতরে/);
    unmount();
    expect(track.stop).toHaveBeenCalled();
  });
});

describe('the install card', () => {
  const offer = () => ({ prompt: vi.fn().mockResolvedValue(undefined), userChoice: Promise.resolve({ outcome: 'accepted' }) });

  test('shows nothing when the browser has not offered installation', () => {
    render(<InstallCard />);
    expect(screen.queryByText('অ্যাপ হিসেবে রাখুন')).not.toBeInTheDocument();
  });

  test('appears when the offer arrives (even after the first render) and installing uses the offer once', async () => {
    render(<InstallCard />);
    const e = offer();
    act(() => {
      window.rqInstall = e;
      window.dispatchEvent(new Event('rq-install'));
    });
    fireEvent.click(await screen.findByRole('button', { name: 'ইনস্টল করুন' }));
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(window.rqInstall).toBeNull();
    await waitFor(() => expect(screen.queryByText('অ্যাপ হিসেবে রাখুন')).not.toBeInTheDocument());
  });

  test('"not now" hides it and it stays hidden on the next visit', async () => {
    window.rqInstall = offer();
    const first = render(<InstallCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'এখন না' }));
    expect(screen.queryByText('অ্যাপ হিসেবে রাখুন')).not.toBeInTheDocument();
    first.unmount();
    window.rqInstall = offer();
    render(<InstallCard />);
    expect(screen.queryByText('অ্যাপ হিসেবে রাখুন')).not.toBeInTheDocument();
  });
});

describe('the install card on the menu (a new guest who scanned with the phone camera)', () => {
  const offer = () => ({ prompt: vi.fn().mockResolvedValue(undefined), userChoice: Promise.resolve({ outcome: 'accepted' }) });

  beforeEach(() => {
    resetCustomer();
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, SESSION_TOKEN);
    mockApi({ 'GET /public/r/:slug/t/:qr': entryBody({ sessionToken: null }) });
  });
  afterEach(() => {
    delete window.onbeforeinstallprompt;
  });

  test('below the dishes, once the browser has offered installation', async () => {
    window.onbeforeinstallprompt = null; // a browser that can install has this property
    window.rqInstall = offer();
    renderCustomer(BASE);
    expect(await screen.findByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument();
    expect(await screen.findByText('অ্যাপ হিসেবে রাখুন')).toBeInTheDocument();
  });

  test('not shown on a browser that cannot install, and not before an offer exists', async () => {
    renderCustomer(BASE);
    await screen.findByText('কাচ্চি বিরিয়ানি');
    window.onbeforeinstallprompt = null;
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByText('অ্যাপ হিসেবে রাখুন')).not.toBeInTheDocument();
  });
});
