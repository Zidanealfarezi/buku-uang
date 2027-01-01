import { generateRequestDetails } from 'web-push';
import { timingSafeEqual, ECDH } from 'node:crypto';
import { guard, liveUser, isLive, loadData, allowAttempts, pushKeys, pushEndpoint, savePush, readPush, dropPush, claimPush, allPushes, AUTH_DEAD } from './_lib.js';

export const config = { maxDuration: 60 };
const MENIT = 60e3, SUBJEK = 'https://buku-uang-six.vercel.app';
const SIBUK = 'Server sedang sibuk, coba lagi sebentar';

// GET  /api/ingat with CRON_SECRET (Vercel, once a day)   -> sends the reminders
// GET  /api/ingat (Bearer token)                          -> { kunci }
// POST /api/ingat { mode:"pasang", sub, zona }            -> { ok: true } ; stores this device, or renews it
// POST /api/ingat { mode:"lepas", endpoint }              -> { ok: true }
// POST /api/ingat { mode:"contoh", endpoint }             -> { ok: true } ; sends a sample to this device
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && isCron(req)) return runDaily(res);
  const session = await guard(req, res); if (!session) return;
  if (req.method === 'GET') return res.json({ kunci: pushKeys().publicKey });
  if (req.method !== 'POST') return res.status(405).end();
  const { mode, sub, zona, endpoint } = req.body || {};
  try {
    if (mode === 'pasang') {
      if (!validSub(sub)) return res.status(400).json({ error: 'Browser ini belum didukung untuk pengingat' });
      await savePush(session, { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, zona: validZone(zona) ? zona : 'Asia/Jakarta' });
      return res.json({ ok: true });
    }
    if (!pushEndpoint(endpoint)) return res.status(400).json({ error: 'endpoint' });
    if (mode === 'lepas') { await dropPush(session.u, endpoint); return res.json({ ok: true }); }
    if (mode === 'contoh') {
      if (!(await allowAttempts(res, [['contoh:' + session.u, 5, 15 * MENIT]]))) return;
      const push = await readPush(session.u, endpoint);
      const hasil = push ? await send(push.data, 'Pengingat aktif. Contohnya: Ada 1 tagihan jatuh tempo besok') : 'mati';
      if (hasil === 'mati') { if (push) await dropPush(session.u, endpoint, push.etag); return res.status(404).json({ error: 'Pengingat di perangkat ini sudah tidak aktif. Nyalakan lagi' }); }
      if (hasil !== 'ok') return res.status(503).json({ error: 'Contoh gagal dikirim. Coba lagi sebentar' });
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'mode' });
  } catch (e) {
    if (e === AUTH_DEAD) return res.status(401).json({ error: 'login' });
    console.error(e);
    return res.status(503).json({ error: SIBUK });
  }
}

function isCron(req) {
  const secret = process.env.CRON_SECRET || '', got = Buffer.from(String(req.headers.authorization || '')), want = Buffer.from('Bearer ' + secret);
  return secret.length >= 16 && got.length === want.length && timingSafeEqual(got, want);
}
const bytes = (s, n) => typeof s === 'string' && /^[A-Za-z0-9_-]+=*$/.test(s) && s.length < 200 && Buffer.from(s, 'base64url').length === n;
const onCurve = s => { try { return !!ECDH.convertKey(Buffer.from(s, 'base64url'), 'prime256v1'); } catch { return false; } };
const validSub = s => !!s && pushEndpoint(s.endpoint) && bytes(s.keys?.p256dh, 65) && onCurve(s.keys.p256dh) && bytes(s.keys?.auth, 16);
function validZone(z) { if (typeof z !== 'string' || z.length > 64) return false; try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } }

/** 'ok', 'mati' when the device no longer accepts messages, or 'gagal'. Never follows redirects: the address comes from a client. */
async function send(sub, isi) {
  try {
    const { publicKey, privateKey } = pushKeys();
    const r = generateRequestDetails(sub, JSON.stringify({ isi }), { TTL: 12 * 3600, urgency: 'normal', contentEncoding: 'aes128gcm', vapidDetails: { subject: SUBJEK, publicKey, privateKey } });
    const { 'Content-Length': _, ...headers } = r.headers;
    const j = await fetch(r.endpoint, { method: 'POST', headers, body: r.body, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (j.ok) return 'ok';
    console.error('push', j.status, new URL(sub.endpoint).hostname);
    return j.status === 404 || j.status === 410 ? 'mati' : 'gagal';
  } catch (e) { console.error('push', e?.message); return 'gagal'; }
}

/* ---------- the daily run ---------- */
const n0 = x => Number(x) || 0, DAY = 864e5;
const dayIn = zona => new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now()));
/** Counts unpaid debts by due date. Same arithmetic as sisa() in app.js. */
export function dueText(d, today) {
  const paid = {}; let lewat = 0, hari = 0, besok = 0, ingatkan = false;
  for (const t of Object.values(d.tx)) if (t?.hut) paid[t.hut] = (paid[t.hut] || 0) + n0(t.jml);
  for (const [id, h] of Object.entries(d.hutang)) {
    if (!h || (h.arah || 'aku') !== 'aku' || h.lunas || n0(h.jml) - n0(h.luar) - (paid[id] || 0) <= 0 || !/^\d{4}-\d\d-\d\d$/.test(h.tgl || '')) continue;
    const k = Math.round((Date.parse(h.tgl) - Date.parse(today)) / DAY);
    if (k === 1) { besok++; ingatkan = true; }
    else if (k === 0) { hari++; ingatkan = true; }
    // Overdue only: day 1, day 3, then weekly.
    else if (k < 0) { lewat++; if (k === -1 || k === -3 || k % 7 === 0) ingatkan = true; }
  }
  if (!ingatkan) return '';
  const isi = [[hari, 'jatuh tempo hari ini'], [besok, 'jatuh tempo besok'], [lewat, 'lewat jatuh tempo']].filter(([n]) => n).map(([n, t]) => `${n} tagihan ${t}`);
  return 'Ada ' + isi.join(', ');
}
async function remindUser(u, pushes, hitung) {
  const user = await liveUser(u); let data;
  const satu = async ({ path, lama }) => {
    for (let i = 0; i < 3; i++) {
      const push = await readPush(u, '', path); if (!push) return;
      const s = push.data;
      if (lama || !isLive(user, s)) { await dropPush(u, s.endpoint, push.etag); hitung.dibuang++; return; }
      const today = dayIn(s.zona); if (s.kirim === today) return;
      const isi = dueText(await (data ??= loadData(u)), today); if (!isi) return;
      // Marked before sending: Vercel may run a schedule twice, and a missed day is better than two alerts.
      const etag = await claimPush(u, push, today); if (!etag) continue; // the device registered again meanwhile
      if (!isLive(await liveUser(u), s)) return dropPush(u, s.endpoint, etag); // logged out or deleted meanwhile
      const hasil = await send(s, isi); hitung[hasil]++;
      if (hasil === 'mati') await dropPush(u, s.endpoint, etag);
      return;
    }
  };
  for (const r of await Promise.allSettled(pushes.map(satu))) if (r.status === 'rejected') { hitung.galat++; console.error(r.reason); }
}
async function runDaily(res) {
  const hitung = { ok: 0, mati: 0, gagal: 0, dibuang: 0, galat: 0 };
  try {
    const antre = [...(await allPushes())];
    const kerja = async () => { for (let x; (x = antre.shift());) try { await remindUser(x[0], x[1], hitung); } catch (e) { hitung.galat++; console.error(e); } };
    await Promise.all(Array.from({ length: 5 }, kerja));
  } catch (e) { console.error(e); return res.status(503).json({ error: SIBUK }); }
  return res.json(hitung);
}
