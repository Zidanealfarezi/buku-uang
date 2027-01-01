import { USERNAME, createUser, liveUser, verifyPassword, makeToken, guard, guardDelete, revokeSession, allowAttempts, refundAttempt, deleteAccount, resumeDeletingAccount, newCode, changePassword, replaceCode, recoverAccount, DELETE_FAILED, ACCOUNT_DELETED } from './_lib.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

const MENIT = 60e3;
// GET  /api/auth  (Bearer token)                          -> { username, name, token, sandi }
// POST /api/auth { mode:"signup", name, username, password } -> { token, username, name, kode }
// POST /api/auth { mode:"login", username, password }        -> { token, username, name }
// POST /api/auth { mode:"logout" } with Bearer token         -> { ok: true }
// POST /api/auth { mode:"delete", password } with Bearer     -> { ok: true }
// POST /api/auth { mode:"ganti", password, baru } with Bearer -> { token, username, name } ; ends all other sessions
// POST /api/auth { mode:"kode", password } with Bearer       -> { kode } ; replaces the recovery code
// POST /api/auth { mode:"pulih", username, kode, baru }      -> { token, username, name, kode } ; ends all other sessions
const sandiSah = s => typeof s === 'string' && s.length >= 8 && s.length <= 128;
const SIBUK = 'Server sedang sibuk, coba lagi sebentar';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const session = await guard(req, res); if (!session) return;
    const { u, user, sid } = session;
    return res.json({ username: u, name: user.name, token: makeToken(u, user, sid), sandi: !!user.hash });
  }
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  // Vercel sets x-real-ip itself, so a client cannot choose it.
  const ip = String(req.headers['x-real-ip'] || 'tanpa-ip');
  const limits = u => [['ip:' + ip, 20, 15 * MENIT], ['user:' + u, 50, 60 * MENIT]];
  if (b.mode === 'delete') {
    const session = await guardDelete(req, res); if (!session) return;
    if (!session.user.hash) return res.status(409).json({ error: 'Akun ini masuk lewat Google. Konfirmasi ulang lewat Google untuk menghapus akun' });
    const batas = limits(session.u);
    if (!(await allowAttempts(res, batas))) return;
    if (!verifyPassword(session.user, b.password)) {
      await sleep(800);
      return res.status(403).json({ error: 'Password salah' });
    }
    await Promise.all(batas.map(([key]) => refundAttempt(key)));
    try {
      if (!(await deleteAccount(session))) return res.status(401).json({ error: 'login' });
      return res.json({ ok: true });
    } catch (e) {
      console.error(e);
      return res.status(503).json({ error: DELETE_FAILED });
    }
  }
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
  if (b.mode === 'ganti' || b.mode === 'kode') {
    const session = await guard(req, res); if (!session) return;
    if (!session.user.hash) return res.status(409).json({ error: 'Akun ini masuk lewat Google dan tidak punya password' });
    if (b.mode === 'ganti' && !sandiSah(b.baru)) return res.status(400).json({ error: 'Password baru 8 sampai 128 karakter' });
    const batas = limits(session.u);
    if (!(await allowAttempts(res, batas))) return;
    if (!verifyPassword(session.user, b.password)) { await sleep(800); return res.status(403).json({ error: 'Password salah' }); }
    await Promise.all(batas.map(([key]) => refundAttempt(key)));
    try {
      const kode = b.mode === 'kode' && newCode();
      const user = await (kode ? replaceCode(session, kode) : changePassword(session, b.baru));
      if (!user) return res.status(401).json({ error: 'login' });
      return res.json(kode ? { kode } : { token: makeToken(session.u, user, session.sid), username: session.u, name: user.name });
    } catch (e) { console.error(e); return res.status(503).json({ error: SIBUK }); }
  }
  const username = String(b.username || '').trim().toLowerCase();
  if (b.mode === 'pulih') {
    if (!USERNAME.test(username)) return res.status(400).json({ error: 'Username 3–24 karakter: huruf kecil, angka, titik, atau garis bawah' });
    if (!sandiSah(b.baru)) return res.status(400).json({ error: 'Password baru 8 sampai 128 karakter' });
    // No limit per username: the code cannot be guessed, and such a limit would let strangers lock the owner out.
    const key = 'pulih:' + ip;
    if (!(await allowAttempts(res, [[key, 10, 15 * MENIT]]))) return;
    try {
      const kode = newCode(), user = await recoverAccount(username, b.kode, b.baru, kode);
      // One answer for an unknown username, an account without a code, and a wrong code.
      if (!user) { await sleep(800); return res.status(401).json({ error: 'Username atau kode pemulihan salah' }); }
      await refundAttempt(key);
      if (user.deleting) { await resumeDeletingAccount(username, user); return res.status(410).json({ error: ACCOUNT_DELETED }); }
      return res.json({ token: makeToken(username, user), username, name: user.name, kode });
    } catch (e) { console.error(e); return res.status(503).json({ error: SIBUK }); }
  }
  const password = String(b.password || '');
  if (!USERNAME.test(username)) return res.status(400).json({ error: 'Username 3–24 karakter: huruf kecil, angka, titik, atau garis bawah' });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Password minimal 8 karakter' });

  if (b.mode === 'signup') {
    if (process.env.ALLOW_SIGNUP === '0') return res.status(403).json({ error: 'Pendaftaran akun baru sedang ditutup' });
    if (!(await allowAttempts(res, [['daftar:' + ip, 10, 60 * MENIT]]))) return;
    const name = String(b.name || '').trim().slice(0, 40) || username;
    try {
      const kode = newCode(), user = await createUser(username, password, name, undefined, kode);
      if (!user) return res.status(409).json({ error: 'Username sudah dipakai' });
      return res.json({ token: makeToken(username, user), username, name, kode });
    } catch (e) {
      console.error(e);
      return res.status(503).json({ error: SIBUK });
    }
  }
  const batas = limits(username);
  if (!(await allowAttempts(res, batas))) return;
  let user;
  try { user = await liveUser(username); }
  catch (e) { console.error(e); return res.status(503).json({ error: 'simpan' }); }
  if (!verifyPassword(user, password)) { await sleep(800); return res.status(401).json({ error: 'Username atau password salah' }); }
  await Promise.all(batas.map(([key]) => refundAttempt(key)));
  if (user.deleting) {
    try { await resumeDeletingAccount(username, user); }
    catch (e) { console.error(e); return res.status(503).json({ error: DELETE_FAILED }); }
    return res.status(410).json({ error: ACCOUNT_DELETED });
  }
  return res.json({ token: makeToken(username, user), username, name: user.name });
}
