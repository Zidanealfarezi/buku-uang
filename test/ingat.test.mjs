import assert from 'node:assert/strict';
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createRequire, registerHooks } from 'node:module';
import test, { beforeEach } from 'node:test';

const ece = createRequire(import.meta.url)('http_ece');
const files = new Map(); let versi = 0;
class BlobPreconditionFailedError extends Error {} class BlobNotFoundError extends Error {}
const taruh = (p, d) => files.set(p, { text: JSON.stringify(d), etag: `"${++versi}"`, uploadedAt: new Date(Date.now() + versi) });
const baca = p => JSON.parse(files.get(p).text);
let sebelumTulis;
globalThis.blobIngat = {
  BlobPreconditionFailedError, BlobNotFoundError,
  async get(p) { const f = files.get(p); return f ? { statusCode: 200, stream: new Response(f.text).body, blob: { etag: f.etag } } : null; },
  async put(p, b, o) { await sebelumTulis?.(p); const f = files.get(p); if (o.ifMatch && o.ifMatch !== f?.etag) throw new BlobPreconditionFailedError(); if (f && !o.allowOverwrite) throw new Error('ada'); taruh(p, JSON.parse(b)); return { etag: files.get(p).etag }; },
  async head(p) { const f = files.get(p); if (!f) throw new BlobNotFoundError(); return { etag: f.etag, uploadedAt: f.uploadedAt }; },
  async list({ prefix }) { return { blobs: [...files].filter(([p]) => p.startsWith(prefix)).map(([pathname, f]) => ({ pathname, etag: f.etag, uploadedAt: f.uploadedAt })), hasMore: false }; },
  async del(p, o) { const f = files.get(p); if (!f) throw new BlobNotFoundError(); if (o?.ifMatch && o.ifMatch !== f.etag) throw new BlobPreconditionFailedError(); files.delete(p); },
};
const kait = registerHooks({ resolve: (s, c, n) => s === '@vercel/blob' ? { shortCircuit: true, url: 'data:text/javascript,export const { get, put, del, list, head, BlobNotFoundError, BlobPreconditionFailedError } = globalThis.blobIngat;' } : n(s, c) });
const [{ default: ingat, dueText }, { default: auth }, lib] = await Promise.all([import('../api/ingat.js'), import('../api/auth.js'), import('../api/_lib.js')]);
kait.deregister();
process.env.SESSION_SECRET = 'rahasia-tes'; process.env.ALLOW_SIGNUP = '1'; const CRON = process.env.CRON_SECRET = 'rahasia-jadwal-tes-123';

let jawabPush, terkirim;
globalThis.fetch = async (url, o) => { terkirim.push({ url, ...o }); return new Response(null, { status: typeof jawabPush === 'function' ? jawabPush(url) : jawabPush }); };
console.error = () => {};
beforeEach(() => { files.clear(); terkirim = []; jawabPush = 201; sebelumTulis = undefined; taruh('bukuuang/meta.json', {}); });

async function minta(h, { method = 'POST', token, body } = {}) {
  const r = { status: 200, setHeader() {} }; await h({ method, headers: token ? { authorization: 'Bearer ' + token } : {}, body, query: {} }, { setHeader() {}, status(c) { r.status = c; return this; }, json(b) { r.body = b; }, end() {} }); return r;
}
const daftar = async (username = 'budi') => (await minta(auth, { body: { mode: 'signup', username, name: 'Budi', password: 'kata-sandi' } })).body.token;
const perangkat = (n = 'a') => { const e = createECDH('prime256v1'); e.generateKeys(); const rahasia = randomBytes(16); return { e, rahasia, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: e.getPublicKey('base64url'), auth: rahasia.toString('base64url') } } }; };
const pasang = (token, p, zona = 'Asia/Jakarta') => minta(ingat, { token, body: { mode: 'pasang', sub: p.sub, zona } });
const jadwal = (token = CRON) => minta(ingat, { method: 'GET', token });
const buka = (p, k) => JSON.parse(ece.decrypt(k.body, { version: 'aes128gcm', privateKey: p.e, authSecret: p.rahasia }).toString());
const langganan = () => [...files.keys()].filter(k => k.startsWith('bukuuang/push/'));
const hariIni = (geser = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(Date.now() + geser * 864e5);
const hutang = (geser, x = {}) => ({ app: 'RahasiaNama', jml: 123456, tgl: hariIni(geser), ...x });
const isiData = (h, tx = {}, u = 'budi') => taruh(`bukuuang/data/${u}.json`, { hutang: h, tx });

test('kunci publik tetap sama, dan butuh login', async () => {
  const t = await daftar(), a = await minta(ingat, { method: 'GET', token: t }), b = await minta(ingat, { method: 'GET', token: t });
  assert.equal(a.body.kunci, b.body.kunci); assert.equal(Buffer.from(a.body.kunci, 'base64url').length, 65); assert.equal(a.body.privateKey, undefined);
  assert.equal((await minta(ingat, { method: 'GET' })).status, 401); assert.equal((await minta(ingat, { body: { mode: 'pasang' } })).status, 401);
});
test('jadwal mengirim jumlah saja, terenkripsi, bertanda tangan, dan sekali sehari', async () => {
  const t = await daftar(), p = perangkat(); assert.equal((await pasang(t, p)).status, 200); isiData({ a: hutang(1), b: hutang(1), c: hutang(0) });
  const r = await jadwal(); assert.deepEqual(r.body, { ok: 1, mati: 0, gagal: 0, dibuang: 0, galat: 0 });
  const k = terkirim[0]; assert.equal(k.url, p.sub.endpoint); assert.equal(k.redirect, 'manual'); assert.deepEqual(buka(p, k), { isi: 'Ada 1 tagihan jatuh tempo hari ini, 2 tagihan jatuh tempo besok' }); assert.ok(!k.body.toString('latin1').includes('tagihan'));
  const [, jwt, kunci] = /^vapid t=([^,]+), ?k=(.+)$/.exec(k.headers.Authorization), [h, b, s] = jwt.split('.'), x = Buffer.from(kunci, 'base64url');
  const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: x.subarray(1, 33).toString('base64url'), y: x.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(h + '.' + b), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
  await jadwal(); assert.equal(terkirim.length, 1); await pasang(t, p); await jadwal(); assert.equal(terkirim.length, 1);
});
test('jadwal ditolak tanpa rahasia yang benar', async () => {
  const t = await daftar(); await pasang(t, perangkat()); isiData({ a: hutang(0) });
  for (const x of [null, 'salah', CRON + 'x', t]) await jadwal(x); process.env.CRON_SECRET = ''; assert.equal((await jadwal('')).status, 401); assert.equal((await jadwal('undefined')).status, 401); process.env.CRON_SECRET = CRON;
  assert.equal(terkirim.length, 0);
});
test('hitungan tagihan sama dengan aplikasi', () => {
  const H = '2027-03-10', h = (tgl, x) => ({ app: 'x', jml: 100, tgl, ...x }), d = (hutang, tx = {}) => dueText({ hutang, tx }, H);
  assert.equal(d({ a: h('2027-03-12') }), ''); assert.equal(d({ a: h('2027-03-11') }), 'Ada 1 tagihan jatuh tempo besok'); assert.equal(d({ a: h('2027-03-11', { arah: 'mereka' }) }), ''); assert.equal(d({ a: h('2027-03-11', { lunas: true }) }), '');
  assert.equal(d({ a: h('2027-03-11') }, { t: { hut: 'a', jml: 100 } }), ''); assert.equal(d({ a: h('2027-03-11', { luar: 40 }) }, { t: { hut: 'a', jml: 60 } }), ''); assert.equal(d({ a: h('2027-03-11', { luar: 40 }) }, { t: { hut: 'a', jml: 59 } }), 'Ada 1 tagihan jatuh tempo besok');
  assert.equal(d({ a: h('') }), ''); assert.equal(d({ a: h('rusak'), b: null }), '');
  for (const [tgl, ya] of [['2027-03-09', 1], ['2027-03-08', 0], ['2027-03-07', 1], ['2027-03-05', 0], ['2027-03-03', 1], ['2027-02-24', 1], ['2027-02-23', 0]]) assert.equal(d({ a: h(tgl) }), ya ? 'Ada 1 tagihan lewat jatuh tempo' : '', tgl);
  assert.equal(d({ a: h('2027-03-08'), b: h('2027-03-10') }), 'Ada 1 tagihan jatuh tempo hari ini, 1 tagihan lewat jatuh tempo'); assert.equal(dueText({ hutang: { a: h('2027-01-01') }, tx: {} }, '2026-12-31'), 'Ada 1 tagihan jatuh tempo besok');
});
test('tanpa tagihan tidak ada pesan', async () => { const t = await daftar(); await pasang(t, perangkat()); isiData({ a: hutang(5) }); await jadwal(); assert.equal(terkirim.length, 0); assert.equal(langganan().length, 1); });
test('logout, ganti password, sesi habis, dan akun yang diganti menghentikan pengingat', async t0 => {
  for (const akhiri of [t => minta(auth, { token: t, body: { mode: 'logout' } }), t => minta(auth, { token: t, body: { mode: 'ganti', password: 'kata-sandi', baru: 'kata-sandi-2' } }), async () => { const p = 'bukuuang/users/budi.json'; taruh(p, { ...baca(p), salt: 'f'.repeat(32) }); }, async () => { const p = langganan()[0]; taruh(p, { ...baca(p), exp: 1 }); }]) {
    files.clear(); taruh('bukuuang/meta.json', {}); const t = await daftar(); await pasang(t, perangkat()); isiData({ a: hutang(0) }); await akhiri(t);
    const r = await jadwal(); assert.equal(r.body.dibuang, 1); assert.equal(terkirim.length, 0); assert.equal(langganan().length, 0);
  }
});
test('hapus akun menghapus perangkatnya', async () => { const t = await daftar(); await pasang(t, perangkat()); assert.equal((await minta(auth, { token: t, body: { mode: 'delete', password: 'kata-sandi' } })).status, 200); assert.equal(langganan().length, 0); });
test('sesi yang berakhir saat memasang tidak meninggalkan langganan', async () => {
  const t = await daftar(); sebelumTulis = p => { if (p.startsWith('bukuuang/push/')) files.delete('bukuuang/users/budi.json'); }; assert.equal((await pasang(t, perangkat())).status, 401); assert.equal(langganan().length, 0);
});
test('alamat asing, kunci rusak, dan zona salah', async () => {
  const t = await daftar(), p = perangkat();
  for (const e of ['http://fcm.googleapis.com/x', 'https://contoh.com/x', 'https://fcm.googleapis.com.contoh.com/', 'https://contoh.com/fcm.googleapis.com', 'https://fcm.googleapis.com:8443/', 'https://a@fcm.googleapis.com/', p.sub.endpoint + '#b', 'https://127.0.0.1/', 'https://evilpush.apple.com/', 5, null]) assert.equal((await pasang(t, { sub: { ...p.sub, endpoint: e } })).status, 400, String(e));
  for (const keys of [undefined, {}, { ...p.sub.keys, auth: 'AAAA' }, { ...p.sub.keys, p256dh: '!' }, { ...p.sub.keys, p256dh: Buffer.alloc(65, 4).toString('base64url') }]) assert.equal((await pasang(t, { sub: { ...p.sub, keys } })).status, 400);
  for (const e of ['https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/x', 'https://wns2-sg2p.notify.windows.com/x']) assert.equal((await pasang(t, { sub: { ...p.sub, endpoint: e } })).status, 200, e);
  await pasang(t, p, 'Bukan/Zona'); assert.ok(langganan().every(k => baca(k).zona === 'Asia/Jakarta'));
});
test('contoh dikirim ke perangkat ini saja, dibatasi, dan perangkat mati dihapus', async () => {
  const t = await daftar(), a = perangkat('a'), b = perangkat('b'), contoh = (p, tok = t) => minta(ingat, { token: tok, body: { mode: 'contoh', endpoint: p.sub.endpoint } }); await pasang(t, a); await pasang(t, b);
  assert.equal((await contoh(a)).status, 200); assert.equal(terkirim.length, 1); assert.match(buka(a, terkirim[0]).isi, /Pengingat aktif/);
  const lain = await daftar('lain'); assert.equal((await contoh(a, lain)).status, 404); assert.equal(terkirim.length, 1);
  jawabPush = 500; assert.equal((await contoh(a)).status, 503); assert.equal(langganan().length, 2); jawabPush = 410; assert.equal((await contoh(a)).status, 404); assert.equal(langganan().length, 1);
  jawabPush = 201; await contoh(b); await contoh(b); assert.equal((await contoh(b)).status, 429);
});
test('perangkat mati dihapus oleh jadwal, dan satu akun rusak tidak menghentikan yang lain', async () => {
  const t = await daftar(), t2 = await daftar('lain'), a = perangkat('a'), b = perangkat('b'); await pasang(t, a); await pasang(t, b); isiData({ a: hutang(0) }); await pasang(t2, perangkat('c')); files.set('bukuuang/data/lain.json', { text: '{rusak', etag: '"x"', uploadedAt: new Date() });
  jawabPush = u => u.endsWith('/a') ? 410 : 201; const r = await jadwal(); assert.deepEqual(r.body, { ok: 1, mati: 1, gagal: 0, dibuang: 0, galat: 1 }); assert.equal(langganan().length, 2);
});
test('lepas menghapus hanya milik sendiri, dan paling banyak 10 perangkat', async () => {
  const t = await daftar(), t2 = await daftar('lain'), a = perangkat('a'); await pasang(t, a); await minta(ingat, { token: t2, body: { mode: 'lepas', endpoint: a.sub.endpoint } }); assert.equal(langganan().length, 1);
  for (let i = 0; i < 2; i++) assert.equal((await minta(ingat, { token: t, body: { mode: 'lepas', endpoint: a.sub.endpoint } })).status, 200); assert.equal(langganan().length, 0);
  for (let i = 0; i < 12; i++) await pasang(t, perangkat('n' + i)); assert.equal(langganan().length, 10); assert.ok(langganan().some(k => baca(k).endpoint.endsWith('/n11'))); assert.ok(!langganan().some(k => baca(k).endpoint.endsWith('/n0')));
});
test('hari dihitung menurut zona perangkat', async t => {
  t.mock.method(Date, 'now', () => Date.UTC(2027, 2, 10, 0)); const tok = await daftar(); // 07.00 di Jakarta, masih 9 Maret di Honolulu
  await pasang(tok, perangkat('a')); await pasang(tok, perangkat('b'), 'Pacific/Honolulu'); isiData({ a: { jml: 1, tgl: '2027-03-11' } }); await jadwal(); assert.deepEqual(terkirim.map(x => x.url.at(-1)), ['a']);
});
test('satu browser dengan dua akun hanya mengingatkan akun yang terakhir mendaftar', async () => {
  const t = await daftar(), t2 = await daftar('lain'), p = perangkat(); await pasang(t, p); await pasang(t2, p); isiData({ a: hutang(0) }); isiData({ a: hutang(1) }, {}, 'lain');
  const r = await jadwal(); assert.equal(r.body.dibuang, 1); assert.equal(terkirim.length, 1); assert.match(buka(p, terkirim[0]).isi, /besok/); assert.deepEqual(langganan().map(k => k.split('/')[2]), ['lain']);
});
test('akun yang mulai dihapus setelah klaim tidak dikirimi', async () => {
  const t = await daftar(); await pasang(t, perangkat()); isiData({ a: hutang(0) }); const U = 'bukuuang/users/budi.json'; sebelumTulis = p => { if (p.startsWith('bukuuang/push/')) taruh(U, { ...baca(U), deleting: Date.now() }); };
  await jadwal(); assert.equal(terkirim.length, 0); assert.equal(langganan().length, 0);
});
test('perangkat yang mendaftar ulang saat jadwal berjalan tetap diingatkan sekali', async () => {
  const t = await daftar(); await pasang(t, perangkat()); isiData({ a: hutang(0) }); let n = 0; sebelumTulis = p => { if (p.startsWith('bukuuang/push/') && !n++) taruh(p, baca(p)); };
  const r = await jadwal(); assert.equal(r.body.ok, 1); assert.equal(terkirim.length, 1); await jadwal(); assert.equal(terkirim.length, 1);
});
test('permintaan lama dari sesi yang berakhir tidak menghapus pendaftaran baru', async () => {
  const t = await daftar(), p = perangkat(), baru = (await minta(auth, { token: t, body: { mode: 'ganti', password: 'kata-sandi', baru: 'kata-sandi-2' } })).body.token; await pasang(baru, p); const isi = baca(langganan()[0]);
  assert.equal((await pasang(t, p)).status, 401); assert.deepEqual(baca(langganan()[0]), isi);
  const asli = 'bukuuang/users/budi.json', u = baca(asli); let n = 0; sebelumTulis = k => { if (k.startsWith('bukuuang/push/') && !n++) { taruh(asli, { ...u, v: u.v + 1 }); taruh(k, { ...isi, v: u.v + 1 }); } };
  assert.equal((await pasang(baru, p)).status, 401); assert.equal(baca(langganan()[0]).v, u.v + 1);
});
