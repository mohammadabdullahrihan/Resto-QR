import { isLocalOrigin, publicAppOrigin, tableQrExample, tableQrUrl } from '../src/features/admin/catalog/qr.js';

const LIVE = 'https://resto-demo.netlify.app';
const LOCAL = 'http://localhost:5174';

describe('the origin a printed QR points at', () => {
  test('on the developer machine it is the local address (that is fine while testing)', () => {
    expect(publicAppOrigin(undefined, LOCAL)).toBe(LOCAL);
    expect(publicAppOrigin('', LOCAL)).toBe(LOCAL);
    expect(publicAppOrigin('http://localhost:5174/', LOCAL)).toBe(LOCAL);
  });

  test('on the live site it is the live address, so the QR never points at localhost', () => {
    expect(publicAppOrigin(undefined, LIVE)).toBe(LIVE);
    expect(publicAppOrigin('', `${LIVE}/`)).toBe(LIVE);
    expect(tableQrUrl('demo', 'tok1', publicAppOrigin(undefined, LIVE))).toBe(`${LIVE}/r/demo/t/tok1`);
  });

  test('a configured public address wins when it is a real one; a path or trailing slash is dropped', () => {
    expect(publicAppOrigin('https://app.example.com/', LIVE)).toBe('https://app.example.com');
    expect(publicAppOrigin('https://app.example.com/some/path?x=1', LOCAL)).toBe('https://app.example.com');
  });

  test('an unusable configured value is ignored: localhost on a real host, the YOUR-DOMAIN placeholder, junk, other schemes', () => {
    expect(publicAppOrigin('http://localhost:5174', LIVE)).toBe(LIVE);
    expect(publicAppOrigin('http://127.0.0.1:5000', LIVE)).toBe(LIVE);
    expect(publicAppOrigin('https://app.YOUR-DOMAIN.com', LIVE)).toBe(LIVE);
    expect(publicAppOrigin('not a url', LIVE)).toBe(LIVE);
    expect(publicAppOrigin('javascript:alert(1)', LIVE)).toBe(LIVE);
    expect(publicAppOrigin('ftp://files.example.com', LIVE)).toBe(LIVE);
  });

  test('isLocalOrigin recognises this-computer-only addresses and nothing else', () => {
    for (const o of ['http://localhost', 'http://localhost:5174', 'https://127.0.0.1:8080', 'http://0.0.0.0:3000', 'http://[::1]:5173']) expect(isLocalOrigin(o), o).toBe(true);
    for (const o of [LIVE, 'https://app.example.com', 'http://192.168.1.20:5174', 'https://localhost.example.com']) expect(isLocalOrigin(o), o).toBe(false);
  });

  test('the "QR opens" example keeps a real ellipsis for the token', () => {
    expect(tableQrExample('demo', LIVE)).toBe(`${LIVE}/r/demo/t/…`);
  });
});
