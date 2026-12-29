import { scannerSupport, tablePathFromQr } from '../src/features/customer/scanQr.js';

// D99: the in-app scanner never follows a scanned address; it takes the table path out of a RestoQR QR and nothing else.
describe('tablePathFromQr', () => {
  const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';

  test('a table QR gives its on-site path', () => {
    expect(tablePathFromQr(`https://app.restoqr.example/r/demo/t/${TOKEN}`)).toBe(`/r/demo/t/${TOKEN}`);
    expect(tablePathFromQr(`http://192.168.0.4:5173/r/padmapar/t/${TOKEN}/`)).toBe(`/r/padmapar/t/${TOKEN}`);
  });

  test('the query, the hash and surrounding spaces are dropped', () => {
    expect(tablePathFromQr(`  https://x.test/r/demo/t/${TOKEN}?utm=1#top \n`)).toBe(`/r/demo/t/${TOKEN}`);
  });

  test('anything that is not a table QR is refused', () => {
    for (const text of [
      'https://example.com/menu.pdf',
      `https://x.test/r/demo/t/${TOKEN}/cart`, // a deeper page is not an entry address
      `https://x.test/r/DEMO/t/${TOKEN}`, // slugs are lower case
      'https://x.test/r/de/t/AbCdEfGhIjKl', // slug too short
      'https://x.test/r/demo/t/short',
      `javascript:alert(1)//r/demo/t/${TOKEN}`,
      `ftp://x.test/r/demo/t/${TOKEN}`,
      '/r/demo/t/AbCdEfGhIjKlMnOp', // not an absolute address
      'just some text',
      '',
      null,
      undefined,
      42,
      `https://x.test/r/demo/t/${'a'.repeat(500)}`,
    ]) {
      expect(tablePathFromQr(text)).toBeNull();
    }
  });
});

describe('scannerSupport', () => {
  const realDetector = window.BarcodeDetector;
  const realMedia = navigator.mediaDevices;
  afterEach(() => {
    if (realDetector) window.BarcodeDetector = realDetector;
    else delete window.BarcodeDetector;
    Object.defineProperty(navigator, 'mediaDevices', { value: realMedia, configurable: true });
  });

  test('needs both a camera and the browser reader', () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    expect(scannerSupport()).toBe('no-camera');
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => {} }, configurable: true });
    delete window.BarcodeDetector;
    expect(scannerSupport()).toBe('no-detector');
    window.BarcodeDetector = class {};
    expect(scannerSupport()).toBe('ok');
  });
});
