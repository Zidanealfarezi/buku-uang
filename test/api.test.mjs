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
let getEtag, failRead, failWrite, failDelete, beforeUserWrite, beforeWrite, beforeDelete;

class BlobPreconditionFailedError extends Error {}
class BlobNotFoundError extends Error {}
function seed(path, data) {
  files.set(path, { text: JSON.stringify(data), etag: `"${++version}"`, uploadedAt: new Date() });
}
const stored = path => JSON.parse(files.get(path).text);

globalThis.cashlogTestBlob = {
  BlobPreconditionFailedError,
  BlobNotFoundError,
  async get(path) {
    if (path === failRead) throw new Error('blob read unavailable');
    const entry = files.get(path);
    return entry ? { statusCode: 200, stream: new Response(entry.text).body, blob: { etag: getEtag?.(path, entry.etag) ?? entry.etag } } : null;
  },
  async put(path, body, options) {
    if (path === failWrite) throw new Error('blob write unavailable');
    if (path === userPath && options.allowOverwrite) {
      assert.ok(options.ifMatch, 'user updates must be conditional');
      userWrites.push(options.ifMatch);
      beforeUserWrite?.();
    }
    if (beforeWrite) await beforeWrite(path, body);
    const current = files.get(path);
    if (options.ifMatch && options.ifMatch !== current?.etag) throw new BlobPreconditionFailedError();
    if (current && !options.allowOverwrite) throw new Error('blob exists');
    const etag = `"${++version}"`;
    files.set(path, { text: body, etag, uploadedAt: new Date() });
    return { etag, url: path };
  },
  async head(path) {
    const entry = files.get(path);
    if (!entry) throw new BlobNotFoundError();
    return { etag: entry.etag, uploadedAt: entry.uploadedAt };
  },
  async list({ prefix, cursor, limit }) {
    const paths = [...files.keys()].filter(p => p.startsWith(prefix)).sort();
    const start = Number(cursor || 0);
    const end = start + limit;
    return { blobs: paths.slice(start, end).map(pathname => ({ pathname, etag: files.get(pathname).etag, uploadedAt: files.get(pathname).uploadedAt })), cursor: String(end), hasMore: end < paths.length };
  },
  async del(path, options) {
    if (beforeDelete) await beforeDelete(path);
    if (path === failDelete) throw new Error('blob delete unavailable');
    if (!files.has(path)) throw new BlobNotFoundError();
    if (options?.ifMatch && options.ifMatch !== files.get(path).etag) throw new BlobPreconditionFailedError();
    files.delete(path);
  },
};

const stub = 'data:text/javascript,export const { get, put, del, list, head, BlobNotFoundError, BlobPreconditionFailedError } = globalThis.cashlogTestBlob;';
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === '@vercel/blob' ? { shortCircuit: true, url: stub } : nextResolve(specifier, context);
  },
});
const [{ default: cadangan }, { default: auth }, { default: data }, { default: media }, { default: scan }] = await Promise.all([
  import('../api/cadangan.js'),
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
  failRead = failWrite = failDelete = beforeUserWrite = beforeWrite = beforeDelete = undefined;
  seed(userPath, oldUser);
  seed('bukuuang/meta.json', { owner: username });
});

async function request(handler, { method = 'GET', token, body, query = {}, ip } = {}) {
  const req = { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(ip ? { 'x-real-ip': ip } : {}) }, body, query };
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

test('data tetap tersimpan saat ETag bacaan ditulis berbeda dari ETag penyimpanan', async () => {
  seed(dataPath, { tx: { lama: { jml: 1 } } });
  getEtag = (path, etag) => path === dataPath ? etag.replace(/"$/, '-gzip"') : etag;
  try {
    const token = await login();
    const res = await request(data, { method: 'POST', token, body: { ops: [{ col: 'tx', id: 'baru', obj: { jml: 2 } }] } });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(stored(dataPath).tx), ['lama', 'baru']);
    assert.equal((await hapus(token)).status, 200);
    assert.ok(!files.has(dataPath) && !files.has(userPath));
  } finally { getEtag = undefined; }
});

/* ---------- hapus akun permanen ---------- */
const backupPrefix = `bukuuang/backup/${username}/`;
const mediaPrefix = `bukuuang/media/${username}/`;
const photo = mediaPrefix + 'foto-lama.jpg';
const googlePath = 'bukuuang/google/identitas.json';
const hapus = (token, pw = password, ip) => request(auth, { method: 'POST', token, ip, body: { mode: 'delete', password: pw } });
const signin = pw => request(auth, { method: 'POST', body: { mode: 'login', username, password: pw } });
const signup = () => request(auth, { method: 'POST', body: { mode: 'signup', username, password } });

function pause() {
  let enter, release;
  const entered = new Promise(r => { enter = r; });
  const released = new Promise(r => { release = r; });
  return { entered, release, async stop() { enter(); await released; } };
}

test('hapus akun membersihkan semua halaman cadangan dan foto, serta memutus seluruh sesi', async () => {
  seed(userPath, { ...oldUser, google: 'identitas' });
  seed(googlePath, { u: username });
  seed(dataPath, { tx: { lama: { jumlah: 50 } } });
  for (let i = 0; i < 7; i++) seed(backupPrefix + i + '.json', {});
  for (let i = 0; i < 1001; i++) seed(mediaPrefix + 'foto-' + i + '.jpg', {});
  const untouched = ['bukuuang/meta.json', 'bukuuang/backup/pengguna2/0.json', 'bukuuang/media/pengguna2/foto.jpg'];
  for (const p of untouched.slice(1)) seed(p, { tetangga: true });
  const token = await login(), other = await login();
  assert.equal((await request(auth, { token })).body.sandi, true);
  assert.deepEqual(await hapus(token), { status: 200, body: { ok: true } });
  for (const handler of [auth, data, media, scan]) assert.equal((await request(handler, { token: other })).status, 401);
  assert.ok([...files.keys()].every(p => !p.startsWith(backupPrefix) && !p.startsWith(mediaPrefix)));
  for (const p of [userPath, dataPath, googlePath]) assert.equal(files.has(p), false);
  for (const p of untouched) assert.equal(files.has(p), true);
  process.env.INITIAL_DATA = '{"tx":{"migrasi":{}}}';
  try {
    const replacement = await login('signup');
    assert.deepEqual((await request(data, { token: replacement })).body.tx, {});
    assert.equal((await request(data, { token })).status, 401);
    assert.equal((await request(media, { token: replacement, query: { id: 'foto-lama' } })).status, 404);
  } finally { delete process.env.INITIAL_DATA; }
});

test('password hapus yang salah dibatasi dan password benar mengembalikan jatah', async t => {
  tanpaJeda(t);
  const token = await login();
  assert.equal((await hapus(token, { password }, 'ip-utama')).status, 403);
  assert.deepEqual(await ulang(19, () => hapus(token, 'salah-sandi', 'ip-utama')), Array(19).fill(403));
  assert.equal((await hapus(token, password, 'ip-utama')).status, 429);
  assert.equal((await hapus(token, password, 'ip-lain')).status, 200);
  const newToken = (await signup()).body.token;
  assert.deepEqual(await ulang(20, () => hapus(newToken, 'salah-sandi', 'ip-lain')), Array(20).fill(403));
});

test('penghapusan yang gagal menolak semua sesi dan bisa diteruskan lewat password tanpa sesi', async t => {
  tanpaJeda(t); t.mock.method(console, 'error', () => {});
  const token = await login();
  seed(photo, {}); failDelete = photo;
  const failure = { status: 503, body: { error: 'Gagal menghapus akun sepenuhnya. Coba lagi sebentar' } };
  assert.deepEqual(await hapus(token), failure);
  assert.ok(stored(userPath).deleting);
  assert.equal((await request(data, { token })).status, 401);
  assert.equal((await logout(token)).status, 401);
  assert.equal((await signin('salah-sandi')).status, 401);
  assert.deepEqual(await signin(password), failure);
  assert.equal((await signup()).status, 409);
  failDelete = undefined;
  assert.deepEqual(await signin(password), { status: 410, body: { error: 'Akun ini sudah dihapus' } });
  assert.equal(files.has(photo), false);
  assert.equal(files.has(userPath), false);
});

test('retry dengan sesi yang sama berhasil dan pendaftaran membersihkan tombstone usang', async t => {
  t.mock.method(console, 'error', () => {});
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const token = await login();
  seed(photo, {}); failDelete = photo;
  assert.equal((await hapus(token)).status, 503);
  failDelete = undefined;
  assert.equal((await hapus(token)).status, 200);
  const next = await login('signup');
  seed(photo, {}); failDelete = photo;
  assert.equal((await hapus(next)).status, 503);
  failDelete = undefined;
  now += 5 * 60e3;
  assert.equal((await signup()).status, 200);
  assert.equal(files.has(photo), false);
});

test('dua proses hapus berjeda tidak menghapus versi data akun pengganti', async () => {
  const token = await login(), other = await login();
  const deletion = pause();
  seed(dataPath, { tx: { lama: {} } });
  beforeDelete = p => {
    if (p !== dataPath) return;
    beforeDelete = undefined;
    return deletion.stop();
  };
  const first = hapus(token);
  await deletion.entered;
  assert.equal((await hapus(other)).status, 200);
  assert.equal((await signup()).status, 200);
  seed(dataPath, { tx: { baru: {} } });
  deletion.release();
  assert.equal((await first).status, 200);
  assert.deepEqual(stored(dataPath).tx, { baru: {} });
});

test('tautan Google yang berpindah akun selama pembersihan tetap utuh', async () => {
  seed(userPath, { ...oldUser, google: 'identitas' });
  seed(googlePath, { u: username });
  const token = await login();
  beforeDelete = p => {
    if (p !== googlePath) return;
    beforeDelete = undefined;
    seed(googlePath, { u: 'pengguna2' });
  };
  assert.equal((await hapus(token)).status, 200);
  assert.deepEqual(stored(googlePath), { u: 'pengguna2' });
});

test('logout yang tertahan tidak menimpa status deleting', async t => {
  t.mock.method(console, 'error', () => {});
  const token = await login(), other = await login();
  seed(photo, {}); failDelete = photo;
  const write = pause();
  beforeWrite = (p, body) => {
    if (p !== userPath || !JSON.parse(body).revoked) return;
    beforeWrite = undefined;
    return write.stop();
  };
  const out = logout(token);
  await write.entered;
  assert.equal((await hapus(other)).status, 503);
  write.release();
  assert.equal((await out).status, 401);
  assert.ok(stored(userPath).deleting);
  assert.equal(stored(userPath).revoked, undefined);
});

test('data, cadangan, dan media yang terlambat ditulis dibersihkan setelah akun terhapus', async () => {
  for (const kind of ['data', 'backup', 'media']) {
    if (!files.has(userPath)) await login('signup');
    const token = await login();
    if (kind === 'backup') seed(dataPath, { tx: { lama: {} } });
    const write = pause();
    const prefix = { data: dataPath, backup: backupPrefix, media: mediaPrefix }[kind];
    beforeWrite = p => {
      if (!p.startsWith(prefix)) return;
      beforeWrite = undefined;
      return write.stop();
    };
    const upload = kind === 'media'
      ? request(media, { method: 'POST', token, body: { image: 'data:image/jpeg;base64,YQ==' } })
      : request(data, { method: 'POST', token, body: { ops: [{ col: 'tx', id: 'baru', obj: {} }] } });
    await write.entered;
    assert.equal((await hapus(token)).status, 200);
    write.release();
    assert.deepEqual(await upload, { status: 401, body: { error: 'login' } });
    assert.ok([...files.keys()].every(p => !p.startsWith(prefix)));
  }
});

/* ---------- pulihkan cadangan ---------- */
const isiCadangan = n => ({ akun: { cash: { nama: 'Cash' } }, tx: Object.fromEntries(Array.from({ length: n }, (_, i) => ['t' + i, { jml: i, tgl: '2026-12-0' + (i + 1) }])), cadangan: '2026-12-30' });
const daftarCadangan = async token => (await request(cadangan, { token })).body.daftar;
const pulihkan = (token, c, x = {}) => request(cadangan, { method: 'POST', token, body: { id: c.id, waktu: c.waktu, ...x } });

test('daftar dan ringkasan cadangan hanya milik pengguna sendiri', async () => {
  seed(backupPrefix + '3.json', isiCadangan(2)); seed('bukuuang/backup/pengguna2/4.json', isiCadangan(5)); seed(backupPrefix + 'asing.json', {});
  assert.equal((await request(cadangan)).status, 401);
  const token = await login(), daftar = await daftarCadangan(token);
  assert.deepEqual(daftar.map(c => c.id), ['3']); assert.ok(daftar[0].waktu > 0);
  const r = await request(cadangan, { token, query: { id: '3' } });
  assert.equal(r.body.waktu, daftar[0].waktu); assert.equal(r.body.jumlah.tx, 2); assert.equal(r.body.jumlah.akun, 1); assert.equal(r.body.terakhir, '2026-12-02');
  for (const id of ['4', '../pengguna2/4', '7', 'asing']) assert.ok([400, 404].includes((await request(cadangan, { token, query: { id } })).status), id);
});
test('pemulihan mengganti data, menyimpan keadaan sebelumnya, dan bisa dibalik', async () => {
  const token = await login(), kini = { ...isiCadangan(1), hutang: { h: { jml: 5 } }, cadangan: new Date().toISOString().slice(0, 10) };
  seed(backupPrefix + '3.json', isiCadangan(3)); seed(dataPath, kini);
  const res = await pulihkan(token, (await daftarCadangan(token))[0]);
  assert.equal(res.status, 200); assert.equal(Object.keys(res.body.tx).length, 3); assert.deepEqual(res.body.hutang, {});
  assert.equal(Object.keys(stored(dataPath).tx).length, 3); assert.equal(stored(dataPath).cadangan, kini.cadangan);
  const balik = (await daftarCadangan(token)).find(c => c.id === 'pulih');
  assert.equal((await pulihkan(token, balik)).status, 200);
  assert.deepEqual(stored(dataPath).hutang, kini.hutang); assert.equal(Object.keys(stored(dataPath).tx).length, 1);
  assert.equal(Object.keys(stored(backupPrefix + 'pulih.json').tx).length, 3);
});
test('cadangan yang sudah berganti atau rusak ditolak tanpa mengubah data', async () => {
  const token = await login(); seed(dataPath, isiCadangan(1)); seed(backupPrefix + '3.json', isiCadangan(3));
  const [c] = await daftarCadangan(token), awal = files.get(dataPath).text;
  assert.equal((await pulihkan(token, c, { waktu: c.waktu - 1 })).status, 409);
  seed(backupPrefix + '3.json', { tx: 'rusak' }); const [d] = await daftarCadangan(token);
  assert.equal((await pulihkan(token, d)).status, 422);
  assert.equal(files.get(dataPath).text, awal);
});
test('kalau keadaan sekarang tidak bisa diamankan, pemulihan dibatalkan', async t => {
  t.mock.method(console, 'error', () => {});
  const token = await login(); seed(dataPath, isiCadangan(1)); seed(backupPrefix + '3.json', isiCadangan(3));
  const [c] = await daftarCadangan(token), awal = files.get(dataPath).text;
  failWrite = backupPrefix + 'pulih.json';
  assert.equal((await pulihkan(token, c)).status, 503); assert.equal(files.get(dataPath).text, awal);
});
test('pembalikan yang gagal tidak menghilangkan cadangan sebelum pemulihan', async t => {
  t.mock.method(console, 'error', () => {});
  const token = await login(); seed(dataPath, isiCadangan(1)); seed(backupPrefix + 'pulih.json', isiCadangan(3));
  const [c] = await daftarCadangan(token); failWrite = dataPath;
  assert.equal((await pulihkan(token, c)).status, 503);
  assert.equal(Object.keys(stored(backupPrefix + 'pulih.json').tx).length, 3);
});
test('hapus akun saat pemulihan berjalan tidak menyisakan data', async () => {
  const token = await login(); seed(dataPath, isiCadangan(1)); seed(backupPrefix + '3.json', isiCadangan(3));
  const [c] = await daftarCadangan(token); let sudah;
  beforeWrite = async path => { if (path === dataPath && !sudah) { sudah = true; assert.equal((await hapus(token)).status, 200); } };
  assert.equal((await pulihkan(token, c)).status, 401); beforeWrite = undefined;
  assert.deepEqual([...files.keys()].filter(p => p.includes(username)), []);
});
