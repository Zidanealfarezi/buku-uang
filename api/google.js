import { createHash, randomBytes } from 'node:crypto';
import { USERNAME, createUser, makeToken, guard, guardDelete, isDeleteSession, checkPassword, liveUser, seal, unseal, allowAttempts, refundAttempt, googleAccount, claimGoogle, linkGoogle, unlinkGoogle, usernameAvailable, deleteAccount, resumeDeletingAccount, DELETE_FAILED, ACCOUNT_DELETED } from './_lib.js';

// Sign in with Google: authorization code flow with PKCE, full-page redirects (popups are unreliable in iPhone Home Screen apps).
// GET  /api/google                                  -> { enabled } ; with Bearer also { terhubung, sandi, pulih }
// GET  /api/google?code&state                       -> back from Google, redirects to /?google=...
// POST /api/google { mode:"mulai" }                 -> { url } ; with Bearer and password: link Google to that account
// POST /api/google { mode:"selesai" }               -> { token, username, name } or { baru:true, name }
// POST /api/google { mode:"daftar", username }      -> { token, username, name }
// POST /api/google { mode:"putus" } with Bearer     -> { ok:true }
// POST /api/google { mode:"hapus" } with Bearer and deletion cookie -> { ok:true }
const MENIT = 60e3;
const id = () => (process.env.GOOGLE_CLIENT_ID || '').trim();
const secret = () => (process.env.GOOGLE_CLIENT_SECRET || '').trim();
const acak = () => randomBytes(32).toString('base64url');
const sha = s => createHash('sha256').update(s);
const ALUR = '__Host-cashlog-alur', TIKET = '__Host-cashlog-tiket';
const HAPUS = '__Host-cashlog-hapus';
const isiCookie = (nama, v, detik) => `${nama}=${v}; Path=/; Max-Age=${detik}; HttpOnly; Secure; SameSite=Lax`;
const hapusCookie = nama => isiCookie(nama, '', 0);
const baca = (req, nama) => unseal(String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(nama + '='))?.slice(nama.length + 1), nama);
function alamat(req) {
  const host = String(req.headers.host || '');
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}/api/google`;
}

async function tukar(req, code, alur) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: id(), client_secret: secret(), redirect_uri: alamat(req), code_verifier: alur.verifier }).toString(),
  });
  if (!r.ok) throw new Error('google token ' + r.status);
  // This token comes straight from Google over TLS, so its signature needs no separate check. Its claims do.
  const p = JSON.parse(Buffer.from(String((await r.json()).id_token).split('.')[1], 'base64url').toString());
  const sah = ['https://accounts.google.com', 'accounts.google.com'].includes(p.iss) && p.aud === id() && p.exp * 1000 > Date.now() &&
    p.nonce === alur.nonce && typeof p.sub === 'string' && p.sub;
  if (!sah) throw new Error('google claims');
  // Only "sub" identifies the person: an email address can change hands.
  return { g: sha('google:' + p.sub).digest('hex'), name: String(p.given_name || p.name || '').trim().slice(0, 40) };
}

async function kembali(req, res) {
  const cookies = [];
  const ke = hasil => { if (cookies.length) res.setHeader('Set-Cookie', cookies); res.setHeader('Location', '/?google=' + hasil); return res.status(302).end(); };
  const alur = baca(req, ALUR), { code, state, error } = req.query;
  if (!alur || typeof state !== 'string' || state !== alur.state) return ke('gagal'); // keeps the cookie: a foreign link must not cancel a real sign-in
  cookies.push(hapusCookie(ALUR));
  if (error) return ke(error === 'access_denied' ? 'batal' : 'gagal');
  if (typeof code !== 'string' || !code) return ke('gagal');
  try {
    const orang = await tukar(req, code, alur);
    if (alur.aksi === 'hapus') {
      const { u, sid, account } = alur.sesi;
      const user = await liveUser(u);
      if (!isDeleteSession(user, alur.sesi) || user.hash) return ke('gagal');
      if (user.google !== orang.g) return ke('beda');
      cookies.push(isiCookie(HAPUS, seal({ u, sid, account, g: orang.g }, HAPUS, 5 * MENIT), 300));
      return ke('hapus');
    }
    if (alur.sesi) return ke(await linkGoogle(alur.sesi, orang.g));
    cookies.push(isiCookie(TIKET, seal(orang, TIKET, 10 * MENIT), 600));
    return ke('masuk');
  } catch (e) { console.error(e); return ke('gagal'); }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const aktif = !!(id() && secret());
  if (req.method === 'GET') {
    if (aktif && req.query?.state !== undefined) return kembali(req, res);
    if (!req.headers.authorization) return res.json({ enabled: aktif });
    const s = await guard(req, res); if (!s) return;
    return res.json({ enabled: aktif, terhubung: !!s.user.google, sandi: !!s.user.hash, pulih: s.user.pulih?.at || 0 });
  }
  if (req.method !== 'POST') return res.status(405).end();
  const { mode, aksi, username: nama, password: sandi } = req.body || {};
  if (!aktif && mode !== 'hapus') return res.status(404).json({ error: 'Login Google belum diaktifkan' });
  const ip = String(req.headers['x-real-ip'] || 'tanpa-ip');
  const masuk = (username, user) => { res.setHeader('Set-Cookie', hapusCookie(TIKET)); return res.json({ token: makeToken(username, user), username, name: user.name }); };
  try {
    if (mode === 'hapus') {
      const s = await guardDelete(req, res); if (!s) return;
      const tiket = baca(req, HAPUS);
      if (!tiket) return res.status(403).json({ error: 'Konfirmasi Google sudah habis. Ulangi dari menu Dompet' });
      if (tiket.u !== s.u || tiket.sid !== s.sid || tiket.account !== s.account || tiket.g !== s.user.google || s.user.hash) {
        res.setHeader('Set-Cookie', hapusCookie(HAPUS));
        return res.status(403).json({ error: 'Konfirmasi Google tidak cocok dengan akun ini' });
      }
      try {
        if (!(await deleteAccount(s))) return res.status(401).json({ error: 'login' });
      } catch (e) {
        console.error(e);
        return res.status(503).json({ error: DELETE_FAILED });
      }
      res.setHeader('Set-Cookie', hapusCookie(HAPUS));
      return res.json({ ok: true });
    }
    if (mode === 'mulai') {
      let sesi;
      if (aksi === 'hapus' || req.headers.authorization) {
        const s = await (aksi === 'hapus' ? guardDelete : guard)(req, res); if (!s) return;
        sesi = { u: s.u, sid: s.sid, account: s.account, exp: s.exp, v: s.v };
        if (aksi === 'hapus') {
          if (s.user.hash || !s.user.google) return res.status(409).json({ error: 'Gunakan password untuk menghapus akun ini' });
        } else {
          // A borrowed session must not become permanent access through someone else's Google account.
          const batas = [['ip:' + ip, 20, 15 * MENIT], ['user:' + s.u, 50, 60 * MENIT]];
          if (!(await allowAttempts(res, batas))) return;
          if (!(await checkPassword(s.u, String(sandi || '').slice(0, 128)))) return res.status(403).json({ error: 'Password salah' });
          await Promise.all(batas.map(([key]) => refundAttempt(key)));
        }
      }
      const alur = { state: acak(), nonce: acak(), verifier: acak(), ...(aksi === 'hapus' ? { aksi } : {}), sesi };
      res.setHeader('Set-Cookie', isiCookie(ALUR, seal(alur, ALUR, 10 * MENIT), 600));
      return res.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: id(), redirect_uri: alamat(req), response_type: 'code', scope: 'openid profile', state: alur.state, nonce: alur.nonce,
        code_challenge: sha(alur.verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' }) });
    }
    if (mode === 'putus') {
      const s = await guard(req, res); if (!s) return;
      if (!s.user.hash) return res.status(409).json({ error: 'Akun ini tidak punya password, jadi Google tidak bisa diputus' });
      return (await unlinkGoogle(s)) ? res.json({ ok: true }) : res.status(401).json({ error: 'login' });
    }
    if (mode !== 'selesai' && mode !== 'daftar') return res.status(400).json({ error: 'mode' });
    const tiket = baca(req, TIKET);
    if (!tiket) return res.status(401).json({ error: 'Waktu login Google habis. Coba lagi' });
    const ada = await googleAccount(tiket.g, mode === 'selesai');
    if (ada?.user.deleting) {
      try { await resumeDeletingAccount(ada.username, ada.user); }
      catch (e) { console.error(e); return res.status(503).json({ error: DELETE_FAILED }); }
      res.setHeader('Set-Cookie', hapusCookie(TIKET));
      return res.status(410).json({ error: ACCOUNT_DELETED });
    }
    if (ada) return masuk(ada.username, ada.user);
    if (process.env.ALLOW_SIGNUP === '0') return res.status(403).json({ error: 'Pendaftaran akun baru sedang ditutup' });
    if (mode === 'selesai') return res.json({ baru: true, name: tiket.name });
    const username = String(nama || '').trim().toLowerCase();
    if (!USERNAME.test(username)) return res.status(400).json({ error: 'Username 3–24 karakter: huruf kecil, angka, titik, atau garis bawah' });
    if (!(await allowAttempts(res, [['daftar:' + ip, 10, 60 * MENIT]]))) return;
    // The link is valid only while the user file names the same Google account, so claiming first is harmless if the name is taken.
    if (!(await usernameAvailable(username))) return res.status(409).json({ error: 'Username sudah dipakai' });
    if (!(await claimGoogle(tiket.g, username))) return res.status(409).json({ error: 'Akun Google ini sedang atau sudah dipakai. Coba lagi sebentar' });
    const user = await createUser(username, null, tiket.name || username, tiket.g);
    if (!user) return res.status(409).json({ error: 'Username sudah dipakai' });
    return masuk(username, user);
  } catch (e) { console.error(e); return res.status(503).json({ error: 'Server sedang sibuk, coba lagi sebentar' }); }
}
