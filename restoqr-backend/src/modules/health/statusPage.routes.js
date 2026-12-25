import { Router } from 'express';
import mongoose from '../../config/mongoose.js';

// `GET /`: what a person sees when they open the API's address in a browser ("is the backend alive?"). Programs (curl, uptime
// monitors) get a small JSON instead. It shows only whether the server and the database answer, the time, and a link to
// /api/v1/health: no version, no environment, no host names, nothing from the request. Static markup, no script, no images,
// so it fits the API's strict Content-Security-Policy.
const router = Router();

const dhakaTime = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'medium' }).format(new Date());

const page = (dbUp) => `<!doctype html>
<html lang="bn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>RestoQR API</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,"Segoe UI","Noto Sans Bengali","Kohinoor Bangla",sans-serif;color:#1c1917;background:radial-gradient(1200px 600px at 80% -10%,#fed7aa 0,transparent 60%),#fff7ed}
  main{width:100%;max-width:440px;background:#fff;border:1px solid #fed7aa;border-radius:24px;padding:32px 28px;box-shadow:0 20px 50px -20px rgba(194,65,12,.35)}
  .logo{width:64px;height:64px;border-radius:18px;display:grid;place-items:center;color:#fff;font-weight:700;font-size:22px;background:linear-gradient(135deg,#ea580c,#9a3412);box-shadow:0 10px 24px -8px rgba(154,52,18,.6)}
  h1{margin:20px 0 4px;font-size:26px;line-height:1.3}
  p{margin:0;color:#57534e;line-height:1.6}
  .pill{display:inline-flex;align-items:center;gap:8px;margin:20px 0;padding:8px 16px;border-radius:999px;font-weight:700;background:${dbUp ? '#dcfce7' : '#fef3c7'};color:${dbUp ? '#14532d' : '#78350f'}}
  .dot{width:10px;height:10px;border-radius:50%;background:${dbUp ? '#16a34a' : '#d97706'}}
  dl{margin:0;border-top:1px solid #ffedd5}
  .row{display:flex;justify-content:space-between;gap:16px;padding:14px 0;border-bottom:1px solid #ffedd5}
  dt{color:#57534e} dd{margin:0;font-weight:700;text-align:right}
  a{display:inline-block;margin-top:20px;color:#9a3412;font-weight:700}
  small{display:block;margin-top:16px;color:#78716c;line-height:1.6}
</style>
</head>
<body>
<main>
  <div class="logo" aria-hidden="true">QR</div>
  <h1>RestoQR API</h1>
  <p>${dbUp ? 'ব্যাকএন্ড সার্ভার চলছে।' : 'সার্ভার চলছে, কিন্তু ডাটাবেসের সাথে সংযোগ নেই।'}<br>${dbUp ? 'The backend is running.' : 'The server is up, but the database is not reachable.'}</p>
  <div class="pill" role="status"><span class="dot"></span>${dbUp ? 'সব ঠিক আছে · All good' : 'সতর্কতা · Degraded'}</div>
  <dl>
    <div class="row"><dt>সার্ভার · Server</dt><dd>চলছে</dd></div>
    <div class="row"><dt>ডাটাবেস · Database</dt><dd>${dbUp ? 'সংযুক্ত' : 'বিচ্ছিন্ন'}</dd></div>
    <div class="row"><dt>সময় · Time (Dhaka)</dt><dd>${dhakaTime()}</dd></div>
  </dl>
  <a href="/api/v1/health">/api/v1/health</a>
  <small>এটা শুধু API সার্ভার। রেস্টুরেন্টের ওয়েবসাইট আলাদা ঠিকানায় থাকে।<br>This is the API server only. The restaurant website lives at a different address.</small>
</main>
</body>
</html>`;

router.get('/', (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).set('Cache-Control', 'no-store');
  if (req.accepts(['json', 'html']) === 'html') return res.type('html').send(page(dbUp));
  return res.json({ name: 'RestoQR API', status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'up' : 'down' });
});

export default router;
