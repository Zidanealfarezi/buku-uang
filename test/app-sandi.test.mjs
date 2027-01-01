import assert from 'node:assert/strict';
import test from 'node:test';
import { Server, Penyimpanan, buka, tenang } from './bantu/aplikasi.mjs';

const AKUN = { cash: { nama: 'Cash', awal: 100000, jenis: 'uang', urut: 1 } }, LAMA = 'rahasia123', BARU = 'sandi-baru-1';
const server = (g = {}) => { const s = new Server({ akun: AKUN }); s.google = { enabled: true, terhubung: false, sandi: true, ...g }; return s; };
const ganti = async (t, v = {}) => { await t.$('gantiPw').picu('click'); await t.isiDialog({ pw: LAMA, baru: BARU, ulang: BARU, ...v }); await tenang(); };
const dialog = t => t.$('ov').classList.contains('show');
const layar = async (t, mode, v) => {
  if (mode === 'pulih') await t.$('lupaBtn').picu('click');
  else await t.$('lseg').picu('click', { target: { closest: () => ({ dataset: { m: mode } }) } });
  for (const [k, x] of Object.entries(v)) t.$(k).value = x;
  await t.$('lockF').picu('submit'); await tenang();
};
const kiriman = (s, mode) => s.permintaan.filter(p => p.body?.mode === mode);

test('kartu Keamanan hanya untuk akun berpassword dan hilang setelah keluar', async () => {
  const s = server(), t = buka(s); await tenang();
  assert.equal(t.$('kKartu').hidden, false); assert.match(t.$('kStatus').textContent, /Belum ada/);
  await t.$('logout').picu('click'); await tenang(); assert.equal(t.$('kKartu').hidden, true);
  const t2 = buka(server({ terhubung: true, sandi: false })); await tenang(); assert.equal(t2.$('kKartu').hidden, true);
});

test('ganti password menyimpan token baru dan antrean offline tetap terkirim', async () => {
  const s = server(), t = buka(s); await tenang();
  s.online = false; t.catat(5000, 'offline'); await tenang();
  await ganti(t); assert.match(t.$('toastT').textContent, /internet/); assert.ok(dialog(t)); assert.equal(t.ls.getItem('bukuUang.token'), 't-budi');
  s.online = true; await t.isiDialog({ pw: LAMA, baru: BARU, ulang: BARU }); await tenang();
  assert.equal(t.ls.getItem('bukuUang.token'), 't-budi-v1'); assert.equal(dialog(t), false); assert.equal(t.$('lock').hidden, true);
  assert.deepEqual(Object.values(s.data.budi.tx).map(x => x.ket), ['offline']);
});

test('ganti password yang salah isi tidak dikirim, password lama salah ditolak', async () => {
  const s = server(), t = buka(s); await tenang();
  await ganti(t, { ulang: 'berbeda-1' }); await ganti(t, { baru: 'pendek', ulang: 'pendek' }); assert.equal(kiriman(s, 'ganti').length, 0);
  await ganti(t, { pw: 'salah-sandi' }); assert.match(t.$('toastT').textContent, /salah/); assert.ok(dialog(t)); assert.equal(t.$('gantiGo').disabled, false);
});

test('ganti password tidak bisa dikirim dua kali', async () => {
  const s = server(), t = buka(s); await tenang(); await t.$('gantiPw').picu('click');
  const v = { pw: LAMA, baru: BARU, ulang: BARU }; await Promise.all([t.isiDialog(v), t.isiDialog(v)]); await tenang();
  assert.equal(kiriman(s, 'ganti').length, 1);
});

test('tab lain memakai token baru tanpa keluar', async () => {
  const s = server(), ls = new Penyimpanan(), a = buka(s, { ls }); await tenang(); const b = buka(s, { ls }); await tenang();
  ls.aktif = a; await ganti(a); ls.aktif = undefined;
  b.catat(7000, 'tab b'); await tenang();
  assert.equal(b.$('lock').hidden, true); assert.deepEqual(Object.values(s.data.budi.tx).map(x => x.ket), ['tab b']);
  assert.equal(s.permintaan.at(-1).auth, 't-budi-v1');
});

test('permintaan lama yang kena 401 setelah token berganti dicoba lagi, bukan keluar', async () => {
  const s = server(), ls = new Penyimpanan(), a = buka(s, { ls }); await tenang(); const b = buka(s, { ls }); await tenang();
  ls.tab.delete(b); // tab ini tidak menerima kabar token baru
  ls.aktif = a; await ganti(a); ls.aktif = undefined;
  b.catat(8000, 'terlambat'); await tenang();
  assert.equal(b.$('lock').hidden, true); await b.jalankan(50);
  assert.deepEqual(Object.values(s.data.budi.tx).map(x => x.ket), ['terlambat']);
});

test('perpanjangan sesi mingguan yang terlambat tidak menimpa token hasil ganti password', async () => {
  const s = server(), ls = new Penyimpanan(); let lepas; const tunggu = new Promise(r => { lepas = r; });
  ls.setItem('bukuUang.token', 't-budi'); ls.setItem('bukuUang.me', '{"username":"budi","name":"budi"}'); ls.setItem('bukuUang.baru', '0');
  s.tahan = p => p.url === '/api/auth' && p.metode === 'GET' ? tunggu : undefined;
  const t = buka(s, { ls }); await tenang(); await ganti(t); lepas(); await tenang();
  assert.equal(ls.getItem('bukuUang.token'), 't-budi-v1');
});

test('membuat kode pemulihan menampilkan, menyalin, dan tidak tertutup ketukan latar', async () => {
  const s = server(), t = buka(s); await tenang();
  await t.$('buatKode').picu('click'); await t.isiDialog({ pw: LAMA }); await tenang();
  const { kode } = s.pulih.budi; assert.ok(t.$('dF').innerHTML.includes(kode)); assert.match(t.$('kStatus').textContent, /dibuat/);
  await t.klik({ salin: kode }); await tenang(); assert.deepEqual(t.salinan, [kode]);
  await t.$('ov').picu('click', { target: { id: 'ov' } }); assert.ok(dialog(t));
  await t.isiDialog({}); assert.equal(dialog(t), false);
});

test('daftar menampilkan kode segera, walaupun sinkronisasi belum selesai', async () => {
  const s = server(), t = buka(s, { masuk: false }); await tenang();
  s.tahan = p => p.url === '/api/data' ? new Promise(() => {}) : undefined;
  t.$('lName').value = 'Ani'; t.$('lUser').value = 'ani'; t.$('lPass').value = t.$('lPass2').value = BARU;
  await t.$('lseg').picu('click', { target: { closest: () => ({ dataset: { m: 'signup' } }) } });
  t.$('lockF').picu('submit'); await tenang();
  assert.ok(dialog(t)); assert.ok(t.$('dF').innerHTML.includes(s.pulih.ani.kode));
  s.tahan = null; assert.doesNotMatch(t.$('toastT').textContent, /dibuat/, 'tidak menutupi tombol Salin');
});

test('lupa password: kode salah ditolak, kode benar masuk dan memberi kode baru', async () => {
  const s = server(); s.pulih.budi = { kode: 'AAAAA-BBBBB-CCCCC-DDDDD', at: 1 };
  const t = buka(s, { masuk: false }); await tenang();
  await layar(t, 'pulih', { lUser: 'budi', lKode: '', lPass: BARU, lPass2: BARU });
  assert.equal(t.$('gMasuk').hidden, true); assert.equal(t.$('kodeBox').hidden, false); assert.match(t.$('gInfo').textContent, /Kode pemulihan/);
  assert.match(t.$('lockMsg').textContent, /Isi kode/); assert.equal(kiriman(s, 'pulih').length, 0);
  t.$('lKode').value = 'salah'; await t.$('lockF').picu('submit'); await tenang(); assert.match(t.$('lockMsg').textContent, /kode pemulihan salah/);
  t.$('lKode').value = 'aaaaa bbbbb ccccc ddddd'; await t.$('lockF').picu('submit'); await tenang();
  assert.equal(t.$('lock').hidden, true); assert.ok(t.$('dF').innerHTML.includes(s.pulih.budi.kode)); assert.notEqual(s.pulih.budi.kode, 'AAAAA-BBBBB-CCCCC-DDDDD');
  assert.equal(t.$('lKode').value, ''); assert.doesNotMatch(t.$('toastT').textContent, /dibuat/, 'tidak menutupi tombol Salin'); assert.match(t.$('total').textContent, /100\.000/);
});
test('kabar token akun lain yang terlambat tidak dipakai', async () => {
  const s = server(), t = buka(s); await tenang(); s.token.set('t-ani', 'ani'); s.data.ani = structuredClone(s.data.budi);
  await t.jendela.picu('storage', { key: 'bukuUang.token', newValue: 't-ani' });
  t.catat(3000, 'milik budi'); await tenang();
  assert.equal(Object.keys(s.data.ani.tx).length, 0); assert.equal(Object.keys(s.data.budi.tx).length, 1);
});
test('profil yang terhapus tab lain saat ganti password disimpan lagi bersama token baru', async () => {
  const s = server(), t = buka(s); await tenang(); let lepas; const tunggu = new Promise(r => { lepas = r; });
  s.tahan = p => p.body?.mode === 'ganti' ? tunggu : undefined;
  await t.$('gantiPw').picu('click'); const kirim = t.isiDialog({ pw: LAMA, baru: BARU, ulang: BARU }); await tenang();
  t.ls.removeItem('bukuUang.token'); t.ls.removeItem('bukuUang.me'); lepas(); await kirim; await tenang();
  assert.equal(t.ls.getItem('bukuUang.token'), 't-budi-v1'); assert.equal(JSON.parse(t.ls.getItem('bukuUang.me')).username, 'budi');
});
test('kartu Keamanan muncul setelah internet kembali', async () => {
  const s = server(); s.online = false; const t = buka(s); await tenang(); assert.equal(t.$('kKartu').hidden, true);
  s.online = true; await t.jendela.picu('online'); await tenang(); assert.equal(t.$('kKartu').hidden, false);
});
test('form lupa password tertahan selama halaman Google sedang disiapkan', async () => {
  const s = server(), t = buka(s, { masuk: false }); await tenang(); let lepas; const tunggu = new Promise(r => { lepas = r; });
  s.tahan = p => p.body?.mode === 'mulai' ? tunggu : undefined;
  const g = t.$('gMasuk').picu('click'); await tenang(); await layar(t, 'login', { lUser: 'budi', lPass: LAMA });
  assert.equal(kiriman(s, 'login').length, 0); lepas(); await g; assert.equal(t.$('lockGo').disabled, false);
});
test('app.js baru tetap berjalan dengan index.html tanpa kartu Keamanan', async () => {
  const t = buka(server(), { tanpa: ['kKartu', 'kStatus', 'gantiPw', 'buatKode', 'kodeBox', 'lKode', 'lupaBtn'] }); await tenang();
  assert.match(t.$('total').textContent, /100\.000/);
});
