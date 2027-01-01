import assert from 'node:assert/strict';
import { createHash, createHmac, scryptSync } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { beforeEach } from 'node:test';

const username = 'pengguna';
const password = 'kata-sandi';
const secret = 'rahasia-khusus-tes';
const userPath = `bukuuang/users/${username}.json`;
const dataPath = `bukuuang/data/${username}.json`;
const day = 864e5;
const files = new Map();
const userWrites = [];
let version = 0;
let failRead, failWrite, beforeUserWrite;

class BlobPreconditionFailedError extends Error {}
function seed(path, data) {
  files.set(path, { text: JSON.stringify(data), etag: `"${++version}"` });
}
const stored = path => JSON.parse(files.get(path).text);

globalThis.cashlogTestBlob = {
  BlobPreconditionFailedError,
  async get(path) {
    if (path === failRead) throw new Error('blob read unavailable');
    const entry = files.get(path);
    return entry ? { statusCode: 200, stream: new Response(entry.text).body, blob: { etag: entry.etag } } : null;
  },
  async put(path, body, options) {
    if (path === failWrite) throw new Error('blob write unavailable');
    if (path === userPath && options.allowOverwrite) {
      assert.ok(options.ifMatch, 'user updates must be conditional');
      userWrites.push(options.ifMatch);
      beforeUserWrite?.();
    }
    const current = files.get(path);
    if (options.ifMatch && options.ifMatch !== current?.etag) throw new BlobPreconditionFailedError();
    if (current && !options.allowOverwrite) throw new Error('blob exists');
    files.set(path, { text: body, etag: `"${++version}"` });
  },
  async del(path) { files.delete(path); },
};

const stub = 'data:text/javascript,export const { get, put, del, BlobPreconditionFailedError } = globalThis.cashlogTestBlob;';
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === '@vercel/blob' ? { shortCircuit: true, url: stub } : nextResolve(specifier, context);
  },
});
const [{ default: auth }, { default: data }, { default: media }, { default: scan }] = await Promise.all([
  import('../api/auth.js'), import('../api/data.js'), import('../api/media.js'), import('../api/scan.js'),
]);
hooks.deregister();
delete globalThis.cashlogTestBlob;

process.env.SESSION_SECRET = secret;
process.env.ALLOW_SIGNUP = '1';
delete process.env.INITIAL_DATA;

const oldUser = { name: 'Pengguna', salt: '0123456789abcdef0123456789abcdef', created: 1 };
oldUser.hash = scryptSync(password, oldUser.salt, 32).toString('hex');
beforeEach(() => {
  files.clear();
  userWrites.length = 0;
  failRead = failWrite = beforeUserWrite = undefined;
  seed(userPath, oldUser);
  seed('bukuuang/meta.json', { owner: username });
});

async function request(handler, { method = 'GET', token, body, query = {} } = {}) {
  const req = { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body, query };
  const res = {
    statusCode: 200,
    setHeader() {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.end(value); },
    end(value) {
      assert.equal(this.ended, undefined, 'only one response');
      this.ended = true;
      this.body = value;
    },
  };
  await handler(req, res);
  assert.equal(res.ended, true);
  return { status: res.statusCode, body: res.body };
}

async function login(mode = 'login') {
  const res = await request(auth, { method: 'POST', body: { mode, username, password } });
  assert.equal(res.status, 200);
  assert.equal(res.body.username, username);
  assert.equal(typeof res.body.token, 'string');
  return res.body.token;
}
const logout = token => request(auth, { method: 'POST', token, body: { mode: 'logout' } });
const claims = token => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());

test('logout mencabut versi awal dan perpanjangan dari sid yang sama saja', async t => {
  let now = Date.UTC(2027, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const first = await login();
  now += 30 * day;
  const second = await login();
  const renewal = await request(auth, { token: first });
  assert.equal(renewal.status, 200);
  const renewed = renewal.body.token;
  assert.match(claims(first).sid, /^[a-f0-9]{32}$/);
  assert.equal(claims(first).sid, claims(renewed).sid);
  assert.equal(claims(first).account, claims(renewed).account);
  assert.ok(!JSON.stringify(claims(first)).includes(oldUser.salt));
  assert.notEqual(claims(first).sid, claims(second).sid);
  assert.ok(claims(renewed).exp > claims(first).exp);

  assert.deepEqual(await logout(first), { status: 200, body: { ok: true } });
  assert.ok(stored(userPath).revoked[claims(first).sid] >= claims(renewed).exp);
  assert.equal((await request(auth, { token: first })).status, 401);
  now += 31 * day;
  assert.ok(claims(renewed).exp > now);
  for (const handler of [auth, data, media, scan]) {
    assert.equal((await request(handler, { token: renewed })).status, 401);
  }
  assert.equal((await request(data, { token: second })).status, 200);
});

test('logout bersamaan mengulang ifMatch dan memangkas pencabutan kedaluwarsa', async () => {
  seed(userPath, { ...oldUser, revoked: { expired: Date.now() - 1 } });
  const first = await login();
  const second = await login();
  const initialEtag = files.get(userPath).etag;
  assert.deepEqual(await Promise.all([logout(first), logout(second)]), [
    { status: 200, body: { ok: true } }, { status: 200, body: { ok: true } },
  ]);
  assert.equal(userWrites.length, 3);
  assert.deepEqual(userWrites.slice(0, 2), [initialEtag, initialEtag]);
  assert.notEqual(userWrites[2], initialEtag);
  const user = stored(userPath);
  assert.deepEqual(Object.keys(user.revoked).sort(), [claims(first).sid, claims(second).sid].sort());
  assert.equal(user.hash, oldUser.hash);
});

test('token lama dan token akun yang direset ditolak, data lama tetap ada', async () => {
  const token = await login();
  const { u, exp, sid, account } = claims(token);
  const key = createHash('sha256').update('cashlog-session-2:' + secret).digest();
  for (const payload of [{ u, exp }, { u, exp, sid }, { u, exp, account }]) {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', key).update(body).digest('base64url');
    assert.equal((await request(auth, { token: `${body}.${signature}` })).status, 401);
  }

  seed(dataPath, { tx: { lama: { jumlah: 1000 } } });
  files.delete(userPath);
  assert.equal((await request(data, { token })).status, 401);
  const replacement = await login('signup');
  assert.notEqual(claims(replacement).account, account);
  assert.equal((await request(data, { token })).status, 401);
  const res = await request(data, { token: replacement });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.tx, { lama: { jumlah: 1000 } });
});

test('logout yang bentrok dengan reset tidak menulis ke akun pengganti', async () => {
  const token = await login();
  const replacement = { ...oldUser, salt: 'fedcba9876543210fedcba9876543210' };
  beforeUserWrite = () => {
    beforeUserWrite = undefined;
    seed(userPath, replacement);
  };
  assert.equal((await logout(token)).status, 401);
  assert.deepEqual(stored(userPath), replacement);
});

test('gangguan Blob saat memeriksa atau mencabut sesi menghasilkan 503', async t => {
  t.mock.method(console, 'error', () => {});
  const token = await login();
  failRead = userPath;
  for (const handler of [auth, data, media, scan]) {
    assert.deepEqual(await request(handler, { token }), { status: 503, body: { error: 'simpan' } });
  }
  assert.equal((await logout(token)).status, 503);
  failRead = undefined;
  failWrite = userPath;
  assert.equal((await logout(token)).status, 503);
  assert.equal((await request(auth, { token })).status, 200);
});

test('data di atas batas menerima ukuran tetap dan penghapusan, tetapi menolak pertumbuhan', async () => {
  const token = await login();
  const big = 'x'.repeat(4_000_000);
  seed(dataPath, { tx: { besar: { catatan: big }, kecil: { n: 1 } } });
  const post = (id, obj) => request(data, { method: 'POST', token, body: { ops: [{ col: 'tx', id, obj }] } });

  assert.deepEqual(await post('baru', {}), { status: 413, body: { error: 'penuh' } });
  assert.deepEqual(Object.keys(stored(dataPath).tx), ['besar', 'kecil']);
  const deleted = await post('kecil', null);
  assert.equal(deleted.status, 200);
  assert.ok(JSON.stringify(deleted.body).length > 4_000_000);
  assert.equal(stored(dataPath).tx.kecil, undefined);
  const unchangedSize = await post('besar', { catatan: 'y' + big.slice(1) });
  assert.equal(unchangedSize.status, 200);
  assert.equal(stored(dataPath).tx.besar.catatan[0], 'y');
  assert.equal((await post('besar', null)).status, 200);
  assert.equal((await post('baru', {})).status, 200);
});

/* ---------- batas percobaan ---------- */
async function coba(ip, { mode = 'login', u = username, pw = 'salah-sandi' } = {}) {
  let status = 200, body; const kepala = {};
  const res = { setHeader(k, v) { kepala[k] = v; }, status(c) { status = c; return this; }, json(v) { body = v; } };
  await auth({ method: 'POST', headers: { 'x-real-ip': ip }, body: { mode, username: u, password: pw } }, res);
  return { status, body, kepala };
}
const tanpaJeda = t => t.mock.method(globalThis, 'setTimeout', f => { queueMicrotask(f); });
const ulang = async (n, f) => { const h = []; for (let i = 0; i < n; i++) h.push((await f(i)).status); return h; };

test('satu jaringan diblokir setelah 20 kali gagal, lalu dibuka lagi setelah 15 menit', async t => {
  tanpaJeda(t); let now = Date.UTC(2027, 0, 1); t.mock.method(Date, 'now', () => now);
  assert.deepEqual(await ulang(20, i => coba('1.1.1.1', { u: 'orang' + i })), Array(20).fill(401));
  const r = await coba('1.1.1.1', { pw: password });
  assert.equal(r.status, 429); assert.match(r.body.error, /15 menit/); assert.equal(r.kepala['Retry-After'], '900');
  assert.equal((await coba('2.2.2.2', { pw: password })).status, 200);
  now += 15 * 60e3 + 1;
  assert.equal((await coba('1.1.1.1', { pw: password })).status, 200);
});
test('satu username diblokir setelah 50 kali gagal dari banyak jaringan', async t => {
  tanpaJeda(t);
  assert.deepEqual(await ulang(50, i => coba('1.1.1.' + i)), Array(50).fill(401));
  assert.equal((await coba('9.9.9.9', { pw: password })).status, 429);
});
test('username yang terblokir tidak menguras jatah jaringan', async t => {
  tanpaJeda(t); await ulang(50, i => coba('1.1.1.' + i));
  assert.deepEqual(await ulang(25, () => coba('9.9.9.9')), Array(25).fill(429));
  await coba('8.8.8.8', { mode: 'signup', u: 'lain', pw: password });
  assert.equal((await coba('9.9.9.9', { u: 'lain', pw: password })).status, 200);
});
test('login yang berhasil tidak menghabiskan jatah', async t => {
  tanpaJeda(t);
  assert.deepEqual(await ulang(60, () => coba('1.1.1.1', { pw: password })), Array(60).fill(200));
});
test('percobaan serentak tidak bisa melewati batas', async t => {
  tanpaJeda(t);
  const h = (await Promise.all(Array.from({ length: 80 }, () => coba('1.1.1.1')))).map(r => r.status);
  assert.ok(h.filter(s => s === 401).length <= 20); assert.ok(h.every(s => s === 401 || s === 429));
});
test('pendaftaran dibatasi 10 per jam dari satu jaringan', async t => {
  tanpaJeda(t);
  assert.deepEqual(await ulang(11, i => coba('1.1.1.1', { mode: 'signup', u: 'baru' + i })), [...Array(10).fill(200), 429]);
});
test('alamat IP tidak tersimpan mentah', async t => {
  tanpaJeda(t); await coba('203.0.113.7');
  const batas = [...files].filter(([k]) => k.startsWith('bukuuang/batas/'));
  assert.ok(batas.length); assert.doesNotMatch(JSON.stringify(batas), /203\.0\.113\.7/);
});
