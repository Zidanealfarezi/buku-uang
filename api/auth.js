import { USERNAME, createUser, checkPassword, makeToken, guard, revokeSession, takeAttempt, refundAttempt } from './_lib.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

const MENIT = 60e3;
/** Uses one attempt of every [key, max, ms]. Answers 429 or 503 and returns false when that is not possible. */
async function izinkan(res, batas) {
  try {
    for (const b of batas) {
      const detik = await takeAttempt(...b);
      if (detik) {
        res.setHeader('Retry-After', String(detik));
        res.status(429).json({ error: `Terlalu banyak percobaan. Coba lagi ${Math.ceil(detik / 60)} menit lagi` });
        return false;
      }
    }
    return true;
  } catch (e) {
    console.error(e);
    res.status(503).json({ error: 'Server sedang sibuk, coba lagi sebentar' });
    return false;
  }
}

// GET  /api/auth  (Bearer token)                          -> { username, name, token }
// POST /api/auth { mode:"signup", name, username, password } -> { token, username, name }
// POST /api/auth { mode:"login", username, password }        -> { token, username, name }
// POST /api/auth { mode:"logout" } with Bearer token         -> { ok: true }
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const session = await guard(req, res); if (!session) return;
    const { u, user, sid } = session;
    return res.json({ username: u, name: user.name, token: makeToken(u, user, sid) });
  }
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  if (b.mode === 'logout') {
    const session = await guard(req, res); if (!session) return;
    try {
      if (!(await revokeSession(session))) return res.status(401).json({ error: 'login' });
      return res.json({ ok: true });
    } catch (e) {
      console.error(e);
      return res.status(503).json({ error: 'simpan' });
    }
  }
  const username = String(b.username || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (!USERNAME.test(username)) return res.status(400).json({ error: 'Username 3–24 karakter: huruf kecil, angka, titik, atau garis bawah' });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Password minimal 8 karakter' });

  // Vercel sets x-real-ip itself, so a client cannot choose it.
  const ip = String(req.headers['x-real-ip'] || 'tanpa-ip');

  if (b.mode === 'signup') {
    if (process.env.ALLOW_SIGNUP === '0') return res.status(403).json({ error: 'Pendaftaran akun baru sedang ditutup' });
    if (!(await izinkan(res, [['daftar:' + ip, 10, 60 * MENIT]]))) return;
    const name = String(b.name || '').trim().slice(0, 40) || username;
    const user = await createUser(username, password, name);
    if (!user) return res.status(409).json({ error: 'Username sudah dipakai' });
    return res.json({ token: makeToken(username, user), username, name });
  }
  const batas = [['ip:' + ip, 20, 15 * MENIT], ['user:' + username, 50, 60 * MENIT]];
  if (!(await izinkan(res, batas))) return;
  const user = await checkPassword(username, password);
  if (!user) { await sleep(800); return res.status(401).json({ error: 'Username atau password salah' }); }
  await Promise.all(batas.map(([key]) => refundAttempt(key)));
  return res.json({ token: makeToken(username, user), username, name: user.name });
}
