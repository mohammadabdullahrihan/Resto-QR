import request from 'supertest';
import { createApp } from '../src/app.js';
import mongoose from '../src/config/mongoose.js';

const app = createApp();
const setState = (value) => Object.defineProperty(mongoose.connection, 'readyState', { value, configurable: true });
// This file needs no database: the page only looks at the connection state.
beforeAll(() => setState(1));
afterAll(() => setState(0));

describe('GET / (status page)', () => {
  test('a browser gets the orange HTML page saying the backend is running', async () => {
    const res = await request(app).get('/').set('Accept', 'text/html,application/xhtml+xml,*/*;q=0.8');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain('RestoQR API');
    expect(res.text).toContain('ব্যাকএন্ড সার্ভার চলছে');
    expect(res.text).toContain('noindex');
    expect(res.text).toContain('#ea580c'); // the brand orange
  });

  test('a program (curl, an uptime monitor) gets small JSON', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'RestoQR API', status: 'ok', db: 'up' });
  });

  test('it fits the API content-security-policy (no script, no external file) and leaks nothing about the setup', async () => {
    const res = await request(app).get('/').set('Accept', 'text/html');
    expect(res.text).not.toMatch(/<script|src=|href="http|<img|<link/i);
    expect(res.text).not.toMatch(/mongo|secret|token|jwt|cloudinary|localhost|127\.0\.0\.1|NODE_ENV|production|development/i);
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
  });

  test('when the database is down it says so, with 503 (like /api/v1/health)', async () => {
    setState(0);
    try {
      const html = await request(app).get('/').set('Accept', 'text/html');
      expect(html.status).toBe(503);
      expect(html.text).toContain('ডাটাবেসের সাথে সংযোগ নেই');
      const json = await request(app).get('/');
      expect(json.status).toBe(503);
      expect(json.body).toEqual({ name: 'RestoQR API', status: 'degraded', db: 'down' });
    } finally {
      setState(1);
    }
  });
});
