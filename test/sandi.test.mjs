import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { beforeEach } from 'node:test';

const files = new Map(); let versi = 0, sebelumTulis;
class BlobPreconditionFailedError extends Error {}
class BlobNotFoundError extends Error {}
globalThis.blobSandi = {
  BlobPreconditionFailedError, BlobNotFoundError,
  async get(p) { const e = files.get(p); return e ? { statusCode: 200, stream: new Response(e.text).body, blob: { etag: e.etag } } : null; },
  async put(p, isi, o) {
    if (sebelumTulis) await sebelumTulis(p);
    const c = files.get(p);
    if (o.ifMatch && o.ifMatch !== c?.etag) throw new BlobPreconditionFailedError();
    if (c && !o.allowOverwrite) throw new Error('blob exists');
    const etag = `"${++versi}"`; files.set(p, { text: String(isi), etag, uploadedAt: new Date() }); return { etag, url: p };
  },
  async head(p) { if (!files.has(p)) throw new BlobNotFoundError(); return files.get(p); },
  async list({ prefix }) { return { blobs: [...files].filter(([p]) => p.startsWith(prefix)).map(([pathname, f]) => ({ pathname, ...f })), hasMore: false }; },
  async del(p, o) {
    if (!files.has(p)) throw new BlobNotFoundError();
    if (o?.ifMatch && o.ifMatch !== files.get(p).etag) throw new BlobPreconditionFailedError();
    files.delete(p);
  },
};
const hooks = registerHooks({ resolve: (s, c, n) => s === '@vercel/blob' ? { shortCircuit: true, url: 'data:text/javascript,export const { get, put, del, list, head, BlobNotFoundError, BlobPreconditionFailedError } = globalThis.blobSandi;' } : n(s, c) });
const [{ default: auth }, { default: data }, { default: media }, { default: google }, { default: cadangan }] = await Promise.all(['auth', 'data', 'media', 'google', 'cadangan'].map(f => import(`../api/${f}.js`)));
hooks.deregister();
Object.assign(process.env, { SESSION_SECRET: 'tes', ALLOW_SIGNUP: '1', GOOGLE_CLIENT_ID: 'klien', GOOGLE_CLIENT_SECRET: 'rahasia' });

const USER = 'bukuuang/users/budi.json', DATA = 'bukuuang/data/budi.json', LAMA = 'kata-sandi', BARU = 'sandi-baru-1';
const isi = p => JSON.parse(files.get(p).text);
const simpan = (p, d) => files.set(p, { text: JSON.stringify(d), etag: `"${++versi}"`, uploadedAt: new Date() });
let sesi, kode, cookie;
beforeEach(async t => {
  files.clear(); sebelumTulis = undefined; cookie = '';
  simpan('bukuuang/meta.json', {});
  const r = await pos({ mode: 'signup', name: 'Budi', username: 'budi', password: LAMA });
  ({ token: sesi, kode } = r.body);
});
async function minta(handler, { method = 'POST', body, token, ip = '1.1.1.1', query = {} } = {}) {
  let status = 200, hasil; const kepala = {};
  const res = { setHeader(k, v) { kepala[k] = v; }, status(c) { status = c; return this; }, json(v) { hasil = v; }, end() {}, send() {} };
  await handler({ method, body, query, headers: { host: 'cashlog.test', 'x-real-ip': ip, cookie, ...(token ? { authorization: 'Bearer ' + token } : {}) } }, res);
  return { status, body: hasil, kepala };
}
const pos = (body, token, ip) => minta(auth, { body, token, ip });
const masuk = async pw => (await pos({ mode: 'login', username: 'budi', password: pw }));
const hidup = async token => (await minta(auth, { method: 'GET', token })).status === 200;
const ganti = (token = sesi, x = {}) => pos({ mode: 'ganti', password: LAMA, baru: BARU, ...x }, token);
const pulih = (k = kode, x = {}, ip) => pos({ mode: 'pulih', username: 'budi', kode: k, baru: BARU, ...x }, undefined, ip);
const tanpaJeda = t => t.mock.method(globalThis, 'setTimeout', f => { queueMicrotask(f); });
const catat = token => minta(data, { token, body: { ops: [{ col: 'tx', id: 'baru', obj: { jml: 2 } }] } });
/** Menjalankan sesuatu tepat sebelum tulisan berikutnya ke file itu. */
const saatMenulis = (awalan, f) => { sebelumTulis = async p => { if (!p.startsWith(awalan)) return; sebelumTulis = undefined; await f(); }; };

test('daftar memberi kode acak dan hanya menyimpan hash-nya', async () => {
  assert.match(kode, /^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.match(isi(USER).pulih.hash, /^[0-9a-f]{64}$/);
  for (const { text } of files.values()) assert.ok(!text.includes(kode) && !text.includes(kode.replaceAll('-', '')));
  const g = await minta(google, { method: 'GET', token: sesi });
  assert.equal(g.body.pulih, isi(USER).pulih.at);
});

test('ganti password mengakhiri sesi lain dan memberi sesi baru', async () => {
  const lain = (await masuk(LAMA)).body.token, r = await ganti();
  assert.equal(r.status, 200);
  assert.deepEqual([await hidup(sesi), await hidup(lain), await hidup(r.body.token)], [false, false, true]);
  assert.equal((await masuk(BARU)).status, 200); assert.equal((await pulih()).status, 200, 'kode tetap berlaku');
});
test('password lama ditolak setelah diganti', async t => { await ganti(); tanpaJeda(t); assert.equal((await masuk(LAMA)).status, 401); });

test('ganti password menolak password salah, password baru tidak sah, dan sesi tidak sah', async t => {
  tanpaJeda(t); const awal = files.get(USER).text;
  assert.equal((await ganti(sesi, { password: 'salah-sandi' })).status, 403);
  for (const baru of ['pendek', 'x'.repeat(129), 12345678, undefined]) assert.equal((await ganti(sesi, { baru })).status, 400);
  assert.equal((await ganti('ngawur')).status, 401);
  assert.equal(files.get(USER).text, awal);
});
test('menebak password lewat ganti dan kode dibatasi', async t => {
  tanpaJeda(t); const h = [];
  for (let i = 0; i < 21; i++) h.push((await pos({ mode: i % 2 ? 'kode' : 'ganti', password: 'salah-sandi', baru: BARU }, sesi)).status);
  assert.deepEqual(h, [...Array(20).fill(403), 429]);
});

test('token dan akun lama tanpa nomor versi tetap berlaku sampai password diganti', async () => {
  const { v, pulih: _, ...lama } = isi(USER); simpan(USER, lama);
  assert.ok(await hidup(sesi));
  assert.equal((await minta(google, { method: 'GET', token: sesi })).body.pulih, 0);
  assert.equal((await ganti()).status, 200); assert.equal(await hidup(sesi), false);
});

test('kode baru menggantikan kode lama tanpa mengakhiri sesi', async t => {
  const r = await pos({ mode: 'kode', password: LAMA }, sesi);
  assert.equal(r.status, 200); assert.notEqual(r.body.kode, kode); assert.ok(await hidup(sesi));
  assert.equal((await pulih(r.body.kode)).status, 200);
  tanpaJeda(t); assert.equal((await pulih(kode)).status, 401);
});

test('pulih mengganti password, mengakhiri semua sesi, dan kodenya sekali pakai', async t => {
  simpan(DATA, { tx: { a: { jml: 1 } } });
  const r = await pulih(' ' + kode.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l'));
  assert.equal(r.status, 200); assert.equal(r.body.username, 'budi'); assert.notEqual(r.body.kode, kode);
  assert.deepEqual([await hidup(sesi), await hidup(r.body.token)], [false, true]);
  assert.deepEqual((await minta(data, { method: 'GET', token: r.body.token })).body.tx, { a: { jml: 1 } });
  assert.equal((await masuk(BARU)).status, 200);
  tanpaJeda(t); assert.equal((await pulih(kode)).status, 401);
});
test('dua pemulihan bersamaan dengan kode yang sama: hanya satu berhasil', async () => {
  const h = await Promise.all([pulih(), pulih(kode, { baru: 'sandi-kedua' })]);
  assert.deepEqual(h.map(r => r.status).sort(), [200, 401]);
  assert.equal(isi(USER).v, 1);
});

test('username tidak ada, akun tanpa kode, akun Google, dan kode salah dijawab sama', async t => {
  tanpaJeda(t);
  simpan('bukuuang/users/tanpa.json', { name: 'T', salt: 'ab', hash: 'cd' }); simpan('bukuuang/users/google.json', { name: 'G', salt: 'ef', google: 'g' });
  const h = [];
  for (const [username, k] of [['hantu', kode], ['tanpa', kode], ['google', kode], ['budi', kode.replace(/^./, c => c === 'A' ? 'B' : 'A')], ['budi', ''], ['budi', null], ['budi', { a: 1 }], ['budi', undefined]]) h.push(await pulih(k ?? null, { username }));
  for (const r of h) assert.deepEqual([r.status, r.body], [401, { error: 'Username atau kode pemulihan salah' }]);
});
test('pemulihan dibatasi per jaringan, tanpa mengunci pemilik di jaringan lain', async t => {
  tanpaJeda(t); const h = [];
  for (let i = 0; i < 11; i++) h.push((await pulih('SALAH')).status);
  assert.deepEqual(h, [...Array(10).fill(401), 429]);
  assert.equal((await pulih(kode, {}, '2.2.2.2')).status, 200);
});

test('akun khusus Google tidak punya password untuk diganti', async () => {
  const { hash, pulih: _, ...u } = isi(USER); simpan(USER, { ...u, google: 'g' });
  assert.equal((await ganti()).status, 409); assert.equal((await pos({ mode: 'kode', password: LAMA }, sesi)).status, 409);
});
test('menghubungkan Google yang dimulai sebelum ganti password ditolak', async () => {
  const m = await minta(google, { token: sesi, body: { mode: 'mulai', password: LAMA } }), q = new URL(m.body.url).searchParams;
  cookie = m.kepala['Set-Cookie'].split(';')[0];
  await ganti();
  const asli = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ id_token: 'h.' + Buffer.from(JSON.stringify({ iss: 'accounts.google.com', aud: 'klien', sub: '9', exp: Date.now() / 1000 + 99, nonce: q.get('nonce') })).toString('base64url') + '.s' }) });
  try { assert.equal((await minta(google, { method: 'GET', query: { code: 'x', state: q.get('state') } })).kepala.Location, '/?google=gagal'); }
  finally { globalThis.fetch = asli; }
  assert.equal(isi(USER).google, undefined);
});

test('akun yang sedang dihapus dituntaskan, tidak dipulihkan', async () => {
  simpan(USER, { ...isi(USER), deleting: Date.now() }); simpan(DATA, {});
  assert.equal((await pulih()).status, 410); assert.ok(!files.has(USER) && !files.has(DATA));
});
test('password yang berganti saat akun hendak dihapus membatalkan penghapusan', async () => {
  saatMenulis(USER, () => ganti(undefined));
  assert.equal((await pos({ mode: 'delete', password: LAMA }, sesi)).status, 401);
  assert.ok(files.has(USER) && !isi(USER).deleting);
});

for (const [nama, akhiri] of [['ganti password', () => ganti()], ['logout', () => pos({ mode: 'logout' }, sesi)]]) {
  test(`${nama} di tengah penyimpanan tidak menghapus data, cadangan, atau foto`, async () => {
    simpan(DATA, { tx: { lama: { jml: 1 } } });
    saatMenulis(DATA, akhiri);
    assert.equal((await catat(sesi)).status, 200);
    assert.deepEqual(Object.keys(isi(DATA).tx), ['lama', 'baru']);
    assert.equal([...files.keys()].filter(p => p.startsWith('bukuuang/backup/budi/')).length, 1);
    assert.equal(await hidup(sesi), false);
  });
  test(`${nama} di tengah unggahan tidak menghapus foto`, async () => {
    saatMenulis('bukuuang/media/', akhiri);
    const r = await minta(media, { token: sesi, body: { image: 'data:image/jpeg;base64,YQ==' } });
    assert.equal(r.status, 200); assert.ok(files.has(`bukuuang/media/budi/${r.body.id}.jpg`));
  });
  test(`${nama} di tengah pemulihan yang bentrok tidak menghilangkan cadangan`, async () => {
    const P = 'bukuuang/backup/budi/pulih.json', hariIni = new Date().toISOString().slice(0, 10);
    simpan(DATA, { tx: { kini: {} }, cadangan: hariIni }); simpan(P, { tx: { dulu: {} } });
    const [c] = (await minta(cadangan, { method: 'GET', token: sesi })).body.daftar;
    // Perangkat lain menyimpan dan sesi berakhir bersamaan, jadi percobaan ulang ditolak.
    saatMenulis(DATA, async () => { await akhiri(); simpan(DATA, { tx: { lain: {} }, cadangan: hariIni }); });
    assert.equal((await minta(cadangan, { token: sesi, body: { id: 'pulih', waktu: c.waktu } })).status, 401);
    assert.deepEqual(isi(P).tx, { dulu: {} }); assert.deepEqual(isi(DATA).tx, { lain: {} });
  });
  for (const ada of [true, false]) test(`${nama} di tengah pemulihan harian ${ada ? 'mempertahankan' : 'tidak meninggalkan'} salinan pembatalan`, async () => {
    const P = 'bukuuang/backup/budi/pulih.json', hariIni = new Date().toISOString().slice(0, 10);
    simpan(DATA, { tx: { kini: {} }, cadangan: hariIni }); simpan('bukuuang/backup/budi/3.json', { tx: { harian: {} } });
    if (ada) simpan(P, { tx: { dulu: {} } });
    const c = (await minta(cadangan, { method: 'GET', token: sesi })).body.daftar.find(x => x.id === '3');
    saatMenulis(DATA, async () => { await akhiri(); simpan(DATA, { tx: { lain: {} }, cadangan: hariIni }); });
    assert.equal((await minta(cadangan, { token: sesi, body: { id: '3', waktu: c.waktu } })).status, 401);
    if (ada) assert.deepEqual(isi(P).tx, { dulu: {} }); else assert.ok(!files.has(P));
  });
}
