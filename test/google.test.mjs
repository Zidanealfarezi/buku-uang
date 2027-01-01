import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { beforeEach } from 'node:test';

const files = new Map(); let versi = 0;
class BlobPreconditionFailedError extends Error {}
class BlobNotFoundError extends Error {}
let delGagal;
globalThis.blobTes = {
  BlobPreconditionFailedError,
  BlobNotFoundError,
  async get(p) { const e = files.get(p); return e ? { statusCode: 200, stream: new Response(e.text).body, blob: { etag: e.etag } } : null; },
  async put(p, text, o) {
    const c = files.get(p);
    if (o.ifMatch && o.ifMatch !== c?.etag) throw new BlobPreconditionFailedError();
    if (c && !o.allowOverwrite) throw new Error('blob exists');
    const etag = `"${++versi}"`;
    files.set(p, { text, etag });
    return { etag, url: p };
  },
  async head(p) {
    if (!files.has(p)) throw new BlobNotFoundError();
    return { etag: files.get(p).etag };
  },
  async list({ prefix }) {
    return { blobs: [...files].filter(([p]) => p.startsWith(prefix)).map(([pathname, { etag }]) => ({ pathname, etag })), hasMore: false };
  },
  async del(p, o) {
    if (p === delGagal) throw new Error('blob delete unavailable');
    if (!files.has(p)) throw new BlobNotFoundError();
    if (o?.ifMatch && o.ifMatch !== files.get(p).etag) throw new BlobPreconditionFailedError();
    files.delete(p);
  },
};
const hooks = registerHooks({ resolve: (s, c, n) => s === '@vercel/blob' ? { shortCircuit: true, url: 'data:text/javascript,export const { get, put, del, list, head, BlobNotFoundError, BlobPreconditionFailedError } = globalThis.blobTes;' } : n(s, c) });
const [{ default: google }, { default: auth }] = await Promise.all([import('../api/google.js'), import('../api/auth.js')]);
hooks.deregister();
Object.assign(process.env, { SESSION_SECRET: 'tes', ALLOW_SIGNUP: '1' });

let klaim, tokenStatus, permintaan;
beforeEach(t => {
  files.clear(); files.set('bukuuang/meta.json', { text: '{}', etag: '"0"' });
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'klien', GOOGLE_CLIENT_SECRET: 'rahasia', ALLOW_SIGNUP: '1' });
  klaim = {}; tokenStatus = 200; permintaan = []; delGagal = undefined;
});
const isiJwt = p => 'h.' + Buffer.from(JSON.stringify(p)).toString('base64url') + '.s';

/** Satu browser: menyimpan cookie dan menjalankan handler. */
function browser() {
  const toples = new Map();
  const minta = async (handler, { method = 'POST', body, query = {}, token } = {}) => {
    const kepala = {}; let status = 200, isi;
    const res = { setHeader(k, v) { kepala[k] = v; }, status(c) { status = c; return this; }, json(v) { isi = v; }, end() {} };
    await handler({ method, body, query, headers: { host: 'cashlog.test', 'x-real-ip': '1.1.1.1', cookie: [...toples].map(([k, v]) => k + '=' + v).join('; '), ...(token ? { authorization: 'Bearer ' + token } : {}) } }, res);
    for (const c of [kepala['Set-Cookie'] || []].flat()) {
      assert.match(c, /^__Host-.*; Path=\/; .*HttpOnly; Secure; SameSite=Lax$/);
      const [k, v] = c.split(';')[0].split('='); if (v) toples.set(k, v); else toples.delete(k);
    }
    return { status, body: isi, lokasi: kepala.Location };
  };
  const mulai = async (token, password = 'kata-sandi') => new URL((await minta(google, { body: { mode: 'mulai', ...(token ? { password } : {}) }, token })).body.url).searchParams;
  const balik = async (q, sub, ubah = {}) => {
    globalThis.fetch = async (url, o) => {
      permintaan.push({ url, body: new URLSearchParams(o.body), q });
      return { ok: tokenStatus === 200, status: tokenStatus, json: async () => ({ id_token: isiJwt({ iss: 'https://accounts.google.com', aud: 'klien', sub, exp: Date.now() / 1000 + 3600, nonce: q.get('nonce'), given_name: 'Budi', ...klaim }) }) };
    };
    return (await minta(google, { method: 'GET', query: { code: 'kode', state: q.get('state'), ...ubah } })).lokasi;
  };
  const post = (mode, x = {}, token) => minta(google, { body: { mode, ...x }, token });
  const sandi = (mode, username, password = 'kata-sandi') => minta(auth, { body: { mode, username, password } });
  return { toples, minta, mulai, balik, post, sandi, lewat: async sub => b2(await balik(await mulai(), sub)) };
  function b2(l) { assert.equal(l, '/?google=masuk'); }
}
const status = (b, token) => b.minta(google, { method: 'GET', token });

test('mati kalau Client ID atau Secret kosong', async () => {
  delete process.env.GOOGLE_CLIENT_SECRET; const b = browser();
  assert.deepEqual((await status(b)).body, { enabled: false }); assert.equal((await b.post('mulai')).status, 404);
});
test('akun Google baru memilih username, lalu masuk langsung berikutnya', async () => {
  const b = browser(); await b.lewat('111');
  assert.deepEqual((await b.post('selesai')).body, { baru: true, name: 'Budi' });
  const d = await b.post('daftar', { username: 'budi' });
  assert.equal(d.status, 200); assert.equal(d.body.name, 'Budi');
  assert.deepEqual((await status(b, d.body.token)).body, { enabled: true, terhubung: true, sandi: false, pulih: 0 });
  assert.equal((await b.post('selesai')).status, 401, 'tiket sekali pakai di browser ini');
  const c = browser(); await c.lewat('111'); assert.equal((await c.post('selesai')).body.username, 'budi');
  const { q, body, url } = permintaan[0];
  assert.equal(url, 'https://oauth2.googleapis.com/token'); assert.equal(q.get('redirect_uri'), 'https://cashlog.test/api/google');
  assert.equal(body.get('redirect_uri'), q.get('redirect_uri')); assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'), q.get('code_challenge'));
});
test('akun tanpa password tidak bisa dimasuki lewat form password', async () => {
  const b = browser(); await b.lewat('111'); await b.post('daftar', { username: 'budi' });
  assert.equal((await b.sandi('login', 'budi')).status, 401);
});
test('akun lama menghubungkan, masuk, lalu memutus Google', async () => {
  const b = browser(), { token } = (await b.sandi('signup', 'lama')).body;
  assert.equal(await b.balik(await b.mulai(token), '222'), '/?google=terhubung');
  const c = browser(); await c.lewat('222'); assert.equal((await c.post('selesai')).body.username, 'lama');
  assert.equal((await b.post('putus', {}, token)).status, 200);
  const d = browser(); await d.lewat('222'); assert.equal((await d.post('selesai')).body.baru, true);
  assert.equal((await b.sandi('login', 'lama')).status, 200);
});
test('satu akun Google hanya untuk satu akun Cashlog', async () => {
  const b = browser(), a1 = (await b.sandi('signup', 'satu')).body.token, a2 = (await b.sandi('signup', 'dua')).body.token;
  assert.equal(await b.balik(await b.mulai(a1), '333'), '/?google=terhubung');
  assert.equal(await b.balik(await b.mulai(a2), '333'), '/?google=dipakai');
  assert.equal(await b.balik(await b.mulai(a1), '444'), '/?google=sudah');
});
test('akun yang hanya punya Google tidak bisa memutusnya', async () => {
  const b = browser(); await b.lewat('111'); const { token } = (await b.post('daftar', { username: 'budi' })).body;
  assert.equal((await b.post('putus', {}, token)).status, 409);
});
test('username yang direset dan didaftarkan ulang tidak bisa dibuka Google lama', async () => {
  const b = browser(), { token } = (await b.sandi('signup', 'lama')).body; await b.balik(await b.mulai(token), '222');
  files.delete('bukuuang/users/lama.json'); await b.sandi('signup', 'lama');
  const c = browser(); await c.lewat('222'); assert.equal((await c.post('selesai')).body.baru, true);
});
test('sesi yang sudah keluar tidak bisa menyelesaikan penghubungan', async () => {
  const b = browser(), { token } = (await b.sandi('signup', 'lama')).body, q = await b.mulai(token);
  await b.minta(auth, { body: { mode: 'logout' }, token });
  assert.equal(await b.balik(q, '222'), '/?google=gagal');
});
test('username milik orang lain tidak bisa diambil', async () => {
  const b = browser(); await b.sandi('signup', 'orang'); await b.lewat('111');
  assert.equal((await b.post('daftar', { username: 'orang' })).status, 409);
  assert.equal((await b.post('daftar', { username: '../x' })).status, 400);
  assert.equal((await b.post('daftar', { username: 'budi' })).status, 200);
});
test('state salah, cookie browser lain, klaim salah, dan token gagal ditolak', async t => {
  t.mock.method(console, 'error', () => {});
  const b = browser();
  assert.equal(await b.balik(await b.mulai(), '1', { state: 'x' }), '/?google=gagal');
  assert.equal(await browser().balik(await b.mulai(), '1'), '/?google=gagal');
  for (const k of [{ aud: 'lain' }, { iss: 'https://jahat.test' }, { exp: 1 }, { nonce: 'x' }, { sub: '' }]) { klaim = k; assert.equal(await b.balik(await b.mulai(), '1'), '/?google=gagal', JSON.stringify(k)); }
  klaim = {}; tokenStatus = 400; assert.equal(await b.balik(await b.mulai(), '1'), '/?google=gagal');
  assert.equal(await b.balik(await b.mulai(), '1', { code: undefined, error: 'access_denied' }), '/?google=batal');
  assert.equal((await b.post('selesai')).status, 401);
});
test('tiket palsu, kedaluwarsa, atau dari cookie alur ditolak', async t => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const b = browser(); await b.mulai();
  b.toples.set('__Host-cashlog-tiket', b.toples.get('__Host-cashlog-alur')); assert.equal((await b.post('selesai')).status, 401);
  await b.lewat('111'); now += 11 * 60e3; assert.equal((await b.post('selesai')).status, 401);
});
test('pendaftaran tertutup juga berlaku untuk Google', async () => {
  process.env.ALLOW_SIGNUP = '0'; const b = browser(); await b.lewat('111');
  assert.equal((await b.post('selesai')).status, 403); assert.equal((await b.post('daftar', { username: 'budi' })).status, 403);
});

/* ---------- temuan review ---------- */
test('menghubungkan Google meminta password akun', async () => {
  const b = browser(), { token } = (await b.sandi('signup', 'lama')).body;
  for (const password of [undefined, 'salah-sandi']) assert.equal((await b.post('mulai', { password }, token)).status, 403);
  assert.equal((await b.post('mulai', { password: 'kata-sandi' }, token)).status, 200);
});
test('penghubungan ditolak kalau sesinya kedaluwarsa sebelum kembali dari Google', async t => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const b = browser(), { token } = (await b.sandi('signup', 'lama')).body; now += 60 * 864e5 - 60e3;
  const q = await b.mulai(token); now += 2 * 60e3;
  assert.equal(await b.balik(q, '222'), '/?google=gagal');
});
test('dua pendaftaran serentak dari satu akun Google tidak meninggalkan akun terkunci', async () => {
  const b = browser(), c = browser(); await b.lewat('111'); await c.lewat('111');
  const h = await Promise.all([b.post('daftar', { username: 'satu' }), c.post('daftar', { username: 'dua' })]);
  const akun = [...files.keys()].filter(k => k.startsWith('bukuuang/users/'));
  assert.equal(akun.length, 1); assert.ok(h.some(r => r.status === 200));
  const kunci = [...files.keys()].find(k => k.startsWith('bukuuang/google/'));
  assert.equal(akun[0], `bukuuang/users/${JSON.parse(files.get(kunci).text).u}.json`);
});
test('klaim yang masih diproses tidak bisa ditimpa, klaim usang bisa', async t => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const b = browser(); await b.lewat('111'); await b.post('daftar', { username: 'satu' });
  files.delete('bukuuang/users/satu.json');
  const c = browser(); await c.lewat('111'); assert.equal((await c.post('daftar', { username: 'dua' })).status, 409);
  now += 2 * 60e3; assert.equal((await c.post('daftar', { username: 'dua' })).status, 200);
});
test('callback dengan state asing tidak membatalkan alur yang sah', async () => {
  const b = browser(), q = await b.mulai();
  assert.equal(await b.balik(q, '1', { state: 'asing' }), '/?google=gagal');
  assert.equal(await b.balik(q, '1'), '/?google=masuk');
});
test('tanpa rahasia server, sesi dan tiket tidak diterbitkan', async t => {
  t.mock.method(console, 'error', () => {});
  const lama = process.env.SESSION_SECRET; delete process.env.SESSION_SECRET; delete process.env.BLOB_READ_WRITE_TOKEN;
  try { assert.equal((await browser().post('mulai')).status, 503); } finally { process.env.SESSION_SECRET = lama; }
});

/* ---------- konfirmasi hapus akun ---------- */
const HAPUS = '__Host-cashlog-hapus';
const userBudi = 'bukuuang/users/budi.json';
const dataBudi = 'bukuuang/data/budi.json';
const backupBudi = 'bukuuang/backup/budi/0.json';
const mediaBudi = 'bukuuang/media/budi/foto.jpg';
const linkBudi = 'bukuuang/google/' + createHash('sha256').update('google:111').digest('hex') + '.json';
const mulaiHapus = (b, token) => b.post('mulai', { aksi: 'hapus' }, token);
const hapus = (b, token) => b.post('hapus', {}, token);
const queryHapus = async (b, token) => {
  const r = await mulaiHapus(b, token);
  assert.equal(r.status, 200);
  const q = new URL(r.body.url).searchParams;
  assert.equal(q.get('prompt'), 'select_account');
  assert.equal(q.get('code_challenge_method'), 'S256');
  return q;
};
async function akunGoogle(b) {
  await b.lewat('111');
  const r = await b.post('daftar', { username: 'budi' });
  assert.equal(r.status, 200);
  return r.body.token;
}
const simpan = p => files.set(p, { text: '{}', etag: `"${++versi}"` });

test('konfirmasi Google hanya menerbitkan tiket dan POST menghapus seluruh akun', async () => {
  const b = browser(), token = await akunGoogle(b);
  const lama = [userBudi, dataBudi, backupBudi, mediaBudi, linkBudi];
  for (const p of [dataBudi, backupBudi, mediaBudi]) simpan(p);
  assert.equal((await b.minta(auth, { body: { mode: 'delete', password: 'kata-sandi' }, token })).status, 409);
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  assert.ok(b.toples.has(HAPUS));
  assert.ok(lama.every(p => files.has(p)));
  assert.deepEqual((await hapus(b, token)).body, { ok: true });
  assert.ok(lama.every(p => !files.has(p)));
  assert.ok(!b.toples.has(HAPUS));
  await b.lewat('111');
  assert.deepEqual((await b.post('selesai')).body, { baru: true, name: 'Budi' });
});

test('akun Google berbeda, password, dan sesi yang dicabut tidak dapat konfirmasi hapus', async () => {
  const b = browser(), token = await akunGoogle(b);
  const sandi = (await b.sandi('signup', 'lama')).body.token;
  assert.equal((await mulaiHapus(b)).status, 401);
  assert.equal((await mulaiHapus(b, sandi)).status, 409);
  assert.equal(await b.balik(await queryHapus(b, token), '222'), '/?google=beda');
  assert.ok(!b.toples.has(HAPUS));
  const q = await queryHapus(b, token);
  await b.minta(auth, { token, body: { mode: 'logout' } });
  assert.equal(await b.balik(q, '111'), '/?google=gagal');
  assert.ok(!b.toples.has(HAPUS));
});

test('tiket hapus menolak cookie beda fungsi, sesi lain, dan masa berlaku habis', async t => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const b = browser(), token = await akunGoogle(b);
  await queryHapus(b, token);
  b.toples.set(HAPUS, b.toples.get('__Host-cashlog-alur'));
  assert.equal((await hapus(b, token)).status, 403);
  await b.lewat('111');
  b.toples.set(HAPUS, b.toples.get('__Host-cashlog-tiket'));
  assert.equal((await hapus(b, token)).status, 403);
  const second = (await b.post('selesai')).body.token;
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  assert.equal((await hapus(b, second)).status, 403);
  assert.ok(!b.toples.has(HAPUS));
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  now += 5 * 60e3;
  const expired = await hapus(b, token);
  assert.equal(expired.status, 403);
  assert.deepEqual(expired.body, { error: 'Konfirmasi Google sudah habis. Ulangi dari menu Dompet' });
  assert.ok(files.has(userBudi));
});

test('Google menyimpan tiket saat 503 dan mengizinkan konfirmasi ulang pada tombstone', async t => {
  t.mock.method(console, 'error', () => {});
  const b = browser(), token = await akunGoogle(b);
  simpan(mediaBudi); delGagal = mediaBudi;
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  const tiket = b.toples.get(HAPUS);
  assert.equal((await hapus(b, token)).status, 503);
  assert.equal(b.toples.get(HAPUS), tiket);
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  delGagal = undefined;
  assert.equal((await hapus(b, token)).status, 200);
  assert.ok(!files.has(mediaBudi) && !files.has(userBudi));
});

test('login Google tanpa sesi melanjutkan penghapusan yang gagal di langkah terakhir', async t => {
  t.mock.method(console, 'error', () => {});
  const b = browser(), token = await akunGoogle(b);
  delGagal = userBudi;
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  assert.equal((await hapus(b, token)).status, 503);
  assert.ok(files.has(userBudi));
  const c = browser(); await c.lewat('111');
  assert.equal((await c.post('selesai')).status, 503);
  delGagal = undefined;
  const selesai = await c.post('selesai');
  assert.equal(selesai.status, 410);
  assert.deepEqual(selesai.body, { error: 'Akun ini sudah dihapus' });
  assert.ok(!files.has(userBudi) && !files.has(linkBudi));
});

test('masuk dengan akun Google baru tidak membaca file pengguna lain', async () => {
  const b = browser(); await b.sandi('signup', 'tetangga');
  const asli = files.get.bind(files), dibaca = [];
  files.get = p => { dibaca.push(p); return asli(p); };
  try {
    await b.lewat('999'); assert.equal((await b.post('selesai')).body.baru, true);
    assert.equal((await b.post('daftar', { username: 'baru' })).status, 200);
  } finally { delete files.get; }
  assert.deepEqual(dibaca.filter(p => p.includes('tetangga')), []);
});

test('status Google tetap memuat jenis akun saat konfigurasi OAuth nonaktif', async () => {
  const b = browser(), token = await akunGoogle(b);
  const sandi = (await b.sandi('signup', 'lama')).body.token;
  delete process.env.GOOGLE_CLIENT_SECRET;
  assert.deepEqual((await status(b)).body, { enabled: false });
  assert.deepEqual((await status(b, token)).body, { enabled: false, terhubung: true, sandi: false, pulih: 0 });
  assert.partialDeepStrictEqual((await status(b, sandi)).body, { enabled: false, terhubung: false, sandi: true });
  assert.equal((await mulaiHapus(b, token)).status, 404);
});

test('klaim Google menunggu tombstone baru dan membersihkan tombstone usang', async t => {
  t.mock.method(console, 'error', () => {});
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const b = browser(), token = await akunGoogle(b);
  simpan(mediaBudi); delGagal = mediaBudi;
  assert.equal(await b.balik(await queryHapus(b, token), '111'), '/?google=hapus');
  assert.equal((await hapus(b, token)).status, 503);
  const c = browser(); await c.lewat('111');
  assert.equal((await c.post('daftar', { username: 'baru' })).status, 409);
  delGagal = undefined; now += 5 * 60e3;
  assert.equal((await c.post('daftar', { username: 'baru' })).status, 200);
  assert.equal(JSON.parse(files.get(linkBudi).text).u, 'baru');
  assert.ok(!files.has(userBudi) && !files.has(mediaBudi));
});
