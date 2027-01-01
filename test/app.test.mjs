import assert from 'node:assert/strict';
import test from 'node:test';
import { Penyimpanan, Server, buka, isi, tenang } from './bantu/aplikasi.mjs';

const AKUN = { cash: { nama: 'Cash', awal: 100000, jenis: 'uang', urut: 1 } };
const ket = s => Object.values(s.data.budi.tx).map(t => t.ket).sort();
const OP = 'bukuUang.op.budi:';

test('membuka aplikasi dengan sesi tersimpan menampilkan data server', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang();
  assert.match(t.$('total').textContent, /100\.000/);
  assert.equal(t.$('lock').hidden, true);
});

/* 1: catatan offline */
test('dua tab offline tidak saling menimpa antrean', async () => {
  const s = new Server({ akun: AKUN }), ls = new Penyimpanan(), a = buka(s, { ls }), b = buka(s, { ls }); await tenang();
  s.online = false;
  a.catat(1000, 'dari A'); b.catat(2000, 'dari B'); await tenang();
  assert.match(a.$('sync').textContent, /Offline/);
  s.online = true;
  buka(s, { ls }); await tenang();
  assert.deepEqual(ket(s), ['dari A', 'dari B']);
  assert.deepEqual(ls.kunci(OP), []);
});
test('antrean versi lama ikut terkirim lalu dibersihkan', async () => {
  const s = new Server({ akun: AKUN }), ls = new Penyimpanan();
  ls.setItem('bukuUang.antre.budi', JSON.stringify(Array.from({ length: 250 }, (_, i) => ({ col: 'tx', id: 'x' + i, obj: { jenis: 'out', jml: 1, ket: 'k' + i } }))));
  buka(s, { ls }); await tenang();
  assert.equal(Object.keys(s.data.budi.tx).length, 250);
  assert.equal(ls.getItem('bukuUang.antre.budi'), null);
});
test('data lokal versi lama tetap tampil saat offline', async () => {
  const s = new Server(), ls = new Penyimpanan(); s.online = false;
  ls.setItem('bukuUang.v1', JSON.stringify(isi({ akun: AKUN })));
  const t = buka(s, { ls }); await tenang();
  assert.match(t.$('total').textContent, /100\.000/);
});
test('penyimpanan HP penuh: pengguna diberi tahu dan catatan tetap terkirim', async () => {
  const s = new Server({ akun: AKUN }), ls = new Penyimpanan(), t = buka(s, { ls }); await tenang();
  ls.penuh = true; s.online = false; t.catat(1000, 'rawan'); await tenang();
  assert.match(t.$('sync').textContent, /Jangan tutup tab ini/); assert.equal(t.$('sync').hidden, false);
  s.online = true; await t.jendela.picu('online'); await tenang();
  assert.deepEqual(ket(s), ['rawan']); assert.equal(t.$('sync').hidden, true);
});
test('banyak catatan offline dikirim dalam sedikit permintaan', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang(); s.online = false;
  for (let i = 0; i < 20; i++) t.catat(1000 + i, 'n' + i);
  await tenang(); s.online = true; const n = s.kirim().length;
  await t.jendela.picu('online'); await tenang();
  assert.equal(ket(s).length, 20); assert.equal(s.kirim().length - n, 1);
});

/* 2: antrean macet */
test('penghapusan di belakang antrean membebaskan ruang saat server penuh', async () => {
  const s = new Server({ akun: AKUN, tx: { besar: { jenis: 'out', jml: 1, tgl: '2026-01-01', dari: 'cash', ket: 'z'.repeat(90000) } } }), t = buka(s); await tenang();
  s.batas = JSON.stringify(s.data.budi).length; s.online = false;
  for (let i = 0; i < 250; i++) t.catat(5000, 'baru');
  s.online = true; await t.jendela.picu('online'); await tenang();
  assert.match(t.$('sync').textContent, /penuh/);
  t.klik({ edit: 'besar' }); await t.$('delB').picu('click'); await tenang();
  assert.deepEqual(ket(s), Array(250).fill('baru'));
  assert.equal(t.$('sync').hidden, true);
});

/* 3 dan 4: keluar dan ganti akun */
test('tombol Keluar mencabut sesi di server dan membersihkan data lokal', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang();
  await t.$('logout').picu('click'); await tenang();
  const k = s.permintaan.find(p => p.body?.mode === 'logout');
  assert.equal(k?.auth, 't-budi'); assert.equal(s.token.has('t-budi'), false);
  assert.equal(t.$('lock').hidden, false); assert.equal(t.ls.getItem('bukuUang.token'), null);
  assert.deepEqual(t.ls.kunci('bukuUang.v1'), []);
});
test('sesi berakhir (401) tidak memanggil logout dan antrean tetap ada', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang();
  s.token.clear(); t.catat(1000, 'x'); await tenang();
  assert.equal(t.$('lock').hidden, false);
  assert.equal(s.permintaan.some(p => p.body?.mode === 'logout'), false);
  assert.equal(t.ls.kunci(OP).length, 1);
});
test('401 di tab lama tidak menghapus sesi baru milik tab lain', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang();
  t.ls.setItem('bukuUang.token', 't-ani'); t.ls.setItem('bukuUang.me', '{"username":"ani","name":"ani"}');
  s.token.delete('t-budi'); t.catat(1000, 'x'); await tenang();
  assert.equal(t.ls.getItem('bukuUang.token'), 't-ani');
});
async function gantiAkun(t, username) {
  await t.$('logout').picu('click');
  t.$('lUser').value = username; t.$('lPass').value = 'rahasia123';
  const p = t.$('lockF').picu('submit'); await tenang(); return p;
}
test('ganti akun saat kiriman berjalan tidak mencampur data', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang();
  let lepas; const pintu = new Promise(r => lepas = r);
  s.tahan = p => p.auth === 't-budi' && p.metode === 'POST' && p.url === '/api/data' ? pintu : undefined;
  t.catat(1000, 'punya budi'); await tenang();
  const p = gantiAkun(t, 'ani'); await tenang(); t.catat(2000, 'punya ani'); lepas(); await p; await tenang();
  assert.deepEqual(Object.values(s.data.ani.tx).map(x => x.ket), ['punya ani']);
  assert.deepEqual(Object.keys(s.data.ani.akun), ['cash', 'shopeepay', 'dana']);
  assert.doesNotMatch(t.$('dayList').innerHTML, /punya budi/);
  assert.deepEqual(ket(s), ['punya budi']);
});
test('antrean terkirim setelah pemiliknya masuk lagi', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang();
  s.online = false; t.catat(1000, 'tertunda'); await tenang(); await t.$('logout').picu('click'); await tenang(); s.online = true;
  t.$('lUser').value = 'budi'; t.$('lPass').value = 'rahasia123'; await t.$('lockF').picu('submit'); await tenang();
  assert.deepEqual(ket(s), ['tertunda']);
});

/* 5: rutin */
const rutin = (x = {}) => ({ r1: { nama: 'Iuran', jml: 5000, jenis: 'out', kat: 'Lainnya', akun: 'cash', tiap: 'minggu', hari: 1, mulai: '2024-01-01', log: {}, ...x } });
test('rutin mingguan tetap muncul setelah lebih dari 120 kejadian tercatat', async () => {
  const log = {}; for (let d = Date.UTC(2024, 0, 1); d < Date.UTC(2026, 11, 28); d += 7 * 864e5) log[new Date(d).toISOString().slice(0, 10)] = 'x';
  const t = buka(new Server({ akun: AKUN, rutin: rutin({ log }) }), { jam: '2027-01-01T12:00:00' }); await tenang();
  assert.match(t.$('todo').innerHTML, /data-x="2026-12-28"/);
});
test('rutin bulanan lebih dari 10 tahun tetap muncul', async () => {
  const log = {}; for (let m = 0; m < 143; m++) log[new Date(Date.UTC(2015, m, 1)).toISOString().slice(0, 10)] = 'x';
  const t = buka(new Server({ akun: AKUN, rutin: rutin({ tiap: 'bulan', mulai: '2015-01-01', log }) }), { jam: '2027-01-01T12:00:00' }); await tenang();
  assert.match(t.$('todo').innerHTML, /data-x="2026-12-01"/); assert.match(t.$('todo').innerHTML, /data-x="2027-01-01"/);
});

/* 7: pembayaran hutang */
test('pembayaran hutang tidak bisa diubah melebihi sisa pokok', async () => {
  const bayar = jml => ({ jenis: 'out', jml, tgl: '2026-01-01', dari: 'cash', kat: 'Cicilan', ket: 'b', hut: 'h1' });
  const s = new Server({ akun: AKUN, hutang: { h1: { app: 'Andi', jml: 100000, luar: 20000 } }, tx: { b1: bayar(30000), b2: bayar(10000) } }), t = buka(s); await tenang();
  const ubah = async n => { t.klik({ edit: 'b1' }); t.$('amt').picu('input', { target: { value: String(n) } }); await t.$('form').picu('submit'); await tenang(); return s.data.budi.tx.b1.jml; };
  assert.equal(await ubah(70001), 30000); assert.match(t.$('toastT').textContent, /70\.000/);
  assert.equal(await ubah(70000), 70000);
});

test('jumlah hutang tidak bisa diubah menjadi kurang dari yang sudah dibayar', async () => {
  const s = new Server({ akun: AKUN, hutang: { h1: { app: 'Andi', jml: 100000, luar: 20000 } }, tx: { b1: { jenis: 'out', jml: 30000, tgl: '2026-01-01', dari: 'cash', hut: 'h1' } } }), t = buka(s); await tenang();
  const ubah = async n => { t.klik({ hut: 'h1' }); await t.isiDialog({ app: 'Andi', jml: String(n), tgl: '', ket: '' }); await tenang(); return s.data.budi.hutang.h1.jml; };
  assert.equal(await ubah(49999), 100000); assert.match(t.$('toastT').textContent, /50\.000/);
  assert.equal(await ubah(50000), 50000);
});
test('hutang lama yang terlanjur lebih kecil dari pembayarannya tetap bisa diubah catatannya', async () => {
  const s = new Server({ akun: AKUN, hutang: { h1: { app: 'Andi', jml: 10000, luar: 20000 } } }), t = buka(s); await tenang();
  t.klik({ hut: 'h1' }); await t.isiDialog({ app: 'Andi', jml: '10000', tgl: '', ket: 'baru' }); await tenang();
  assert.equal(s.data.budi.hutang.h1.ket, 'baru');
});
test('hutang yang ditandai lunas tidak bisa dikecilkan', async () => {
  const s = new Server({ akun: AKUN, hutang: { h1: { app: 'Andi', jml: 10000, lunas: true } } }), t = buka(s); await tenang();
  t.klik({ hut: 'h1' }); await t.isiDialog({ app: 'Andi', jml: '5000', tgl: '', ket: '' }); await tenang();
  assert.equal(s.data.budi.hutang.h1.jml, 10000);
});

/* 8: XSS */
test('nama penalang COD tidak masuk sebagai HTML', async () => {
  const x = '<img src=x onerror=alert(1)>';
  const s = new Server({ akun: AKUN, hutang: { h1: { app: x, jml: 5000, paket: 'p1' } }, tx: { t1: { jenis: 'out', jml: 5000, tgl: '2026-01-01', talang: x, paket: 'p1' } }, paket: { p1: { nama: x, jml: 5000, sampai: '2026-01-01', tx: 't1', hut: 'h1', talang: x } } });
  const t = buka(s); await tenang(); t.klik({ pak: 'p1' });
  assert.match(t.$('dF').innerHTML, /Hutang ke &lt;img/);
  for (const id of ['dF', 'hutBox', 'pakBox', 'dayList', 'riw']) assert.doesNotMatch(t.$(id).innerHTML, /<img src=x/, id);
});

/* 9: foto */
const berfoto = () => new Server({ akun: AKUN, tx: { t1: { jenis: 'out', jml: 1000, tgl: '2026-01-01', dari: 'cash', ket: 'f', album: ['foto-1', 'foto-2'] } } });
const lepasFoto = t => { t.klik({ edit: 't1' }); t.$('alb').picu('click', { target: { closest: () => ({ dataset: { bf: 'foto-1' } }) } }); return t.$('form').picu('submit'); };
test('foto tidak dihapus dari server sebelum perubahan catatan tersimpan', async t0 => {
  let kini = Date.now(); t0.mock.method(Date, 'now', () => kini);
  const s = berfoto(), t = buka(s); await tenang();
  const simpan = s.tahan; let gagal = true; const asli = s.fetch.bind(s);
  s.fetch = (u, o) => gagal && u === '/api/data' ? Promise.reject(new TypeError('offline')) : asli(u, o);
  await lepasFoto(t); await tenang(); kini += 60000; await t.jalankan(20000);
  assert.deepEqual(s.hapus, [], 'belum tersimpan');
  gagal = false; await t.jendela.picu('online'); await tenang(); await t.jalankan(20000);
  assert.deepEqual(s.data.budi.tx.t1.album, ['foto-2']);
  assert.deepEqual(s.hapus, ['foto-1']);
  assert.equal(simpan, null);
});
const campurFoto = () => { const x = (ket, o) => ({ jenis: 'out', jml: 1000, tgl: '2026-01-01', dari: 'cash', ket, ...o });
  return new Server({ akun: AKUN, tx: { a: x('punya-album', { album: ['f1'] }), b: x('punya-struk', { foto: 'f2' }), c: x('tanpa-foto', {}), d: x('album-kosong', { album: [] }) } }); };
test('filter Ada foto mencakup foto album', async () => {
  const t = buka(campurFoto()); await tenang(); t.klik({ fil: 'foto' });
  const h = t.$('riw').innerHTML;
  assert.match(h, /punya-album/); assert.match(h, /punya-struk/); assert.doesNotMatch(h, /tanpa-foto|album-kosong/);
});
test('ekspor Excel menandai catatan yang punya foto album', async () => {
  const lembar = {}, XLSX = { utils: { book_new: () => ({}), aoa_to_sheet: rows => ({ rows }), book_append_sheet: (_, s, n) => { lembar[n] = s.rows; } }, write: () => '' };
  const t = buka(campurFoto(), { tambahan: { window: { XLSX }, XLSX, Blob } }); await tenang();
  await t.$('xls').picu('click'); await tenang();
  const [judul, ...baris] = lembar.Transaksi, k = judul.indexOf('Catatan'), f = judul.indexOf('Ada foto');
  assert.deepEqual(Object.fromEntries(baris.map(b => [b[k], b[f]])), { 'punya-album': 'Ya', 'punya-struk': 'Ya', 'tanpa-foto': '', 'album-kosong': '' });
});
test('hapus catatan lalu batalkan: fotonya tetap ada', async t0 => {
  let kini = Date.now(); t0.mock.method(Date, 'now', () => kini);
  const s = berfoto(), t = buka(s); await tenang();
  t.klik({ edit: 't1' }); await t.$('delB').picu('click'); await tenang();
  assert.equal(s.data.budi.tx.t1, undefined); assert.deepEqual(s.hapus, []);
  await t.$('toastB').picu('click'); await tenang(); kini += 60000; await t.jalankan(20000);
  assert.ok(s.data.budi.tx.t1); assert.deepEqual(s.hapus, []);
});
test('hapus catatan: fotonya dibuang setelah waktu membatalkan lewat', async t0 => {
  let kini = Date.now(); t0.mock.method(Date, 'now', () => kini);
  const s = berfoto(), t = buka(s); await tenang();
  t.klik({ edit: 't1' }); await t.$('delB').picu('click'); await tenang();
  kini += 60000; await t.jalankan(20000);
  assert.deepEqual(s.hapus.sort(), ['foto-1', 'foto-2']);
});

/* 10: login Google */
test('tombol masuk Google tersembunyi bila tidak aktif dan tampil bila aktif', async () => {
  const s0 = new Server(), t0 = buka(s0, { masuk: false }); await tenang();
  assert.equal(t0.$('gMasuk').hidden, true);
  assert.equal(t0.$('gKartu').hidden, true);
  const s1 = new Server(); s1.google = { enabled: true };
  const t1 = buka(s1, { masuk: false }); await tenang();
  assert.equal(t1.$('gMasuk').hidden, false);
  await t1.$('gMasuk').picu('click'); await tenang();
  assert.match(t1.pindah[0], /^https:\/\/accounts\.google\.com\//);
});
test('?google=masuk untuk akun terhubung langsung masuk dan membersihkan URL', async () => {
  const s = new Server({ akun: AKUN }); s.google = { enabled: true, terhubung: true, sandi: true, tiket: { username: 'budi', name: 'Budi' } };
  const t = buka(s, { masuk: false, search: '?google=masuk' }); await tenang();
  assert.deepEqual(t.riwayat, ['/']);
  assert.equal(t.$('lock').hidden, true);
  assert.equal(t.ls.getItem('bukuUang.token'), 't-budi');
  assert.match(t.$('total').textContent, /100\.000/);
  const t2 = buka(s, { search: '?google=masuk' }); await tenang();
  assert.deepEqual(t2.riwayat, ['/']);
  assert.equal(s.permintaan.filter(p => p.url === '/api/google' && p.body?.mode === 'selesai').length, 1);
});
test('akun Google baru memilih username tanpa mengirim password', async () => {
  const s = new Server({ akun: AKUN }); s.google = { enabled: true, tiket: { name: 'Siti' } };
  const t = buka(s, { masuk: false, search: '?google=masuk' }); await tenang();
  assert.deepEqual(t.riwayat, ['/']);
  assert.equal(t.$('lock').hidden, false);
  assert.equal(t.$('passBox').hidden, true);
  assert.equal(t.$('nameBox').hidden, true);
  assert.equal(t.$('gMasuk').hidden, true);
  assert.equal(t.$('lockGo').textContent, 'Buat akun');
  assert.match(t.$('gInfo').textContent, /belum terhubung ke akun Cashlog/);
  t.$('lUser').value = 'siti'; t.$('lPass').value = 'abc';
  await t.$('lockF').picu('submit'); await tenang();
  const d = s.permintaan.find(p => p.url === '/api/google' && p.body?.mode === 'daftar');
  assert.deepEqual(d?.body, { mode: 'daftar', username: 'siti' });
  assert.equal(t.$('lock').hidden, true);
  assert.equal(t.ls.getItem('bukuUang.token'), 't-siti');
  assert.equal(t.$('gKartu').hidden, false);
  assert.equal(t.$('gStatus').textContent, 'Masuk lewat Google');
  assert.equal(t.$('gBtn').hidden, true);
});
test('kartu Dompet untuk ketiga keadaan, hanyaMem, putuskan, dan signOut', async () => {
  const s0 = new Server({ akun: AKUN }), t0 = buka(s0); await tenang();
  assert.equal(t0.$('gKartu').hidden, true);

  const s1 = new Server({ akun: AKUN }), ls1 = new Penyimpanan(); s1.google = { enabled: true, terhubung: false, sandi: true };
  const t1 = buka(s1, { ls: ls1 }); await tenang();
  assert.equal(t1.$('gKartu').hidden, false);
  assert.equal(t1.$('gBtn').hidden, false);
  assert.equal(t1.$('gBtn').textContent, 'Hubungkan Google');
  ls1.penuh = true; s1.online = false; t1.catat(1000, 'rawan'); await tenang();
  await t1.$('gBtn').picu('click'); await tenang();
  assert.equal(t1.pindah.length, 0);
  assert.match(t1.$('toastT').textContent, /Jangan tutup tab ini/);
  s1.online = true; await t1.jendela.picu('online'); await tenang();
  await t1.$('gBtn').picu('click'); await t1.isiDialog({ pw: 'rahasia123' }); await tenang();
  assert.equal(s1.permintaan.find(p => p.body?.mode === 'mulai').body.password, 'rahasia123');
  assert.match(t1.pindah[0], /^https:\/\/accounts\.google\.com\//);

  const s2 = new Server({ akun: AKUN }); s2.google = { enabled: true, terhubung: true, sandi: true };
  const t2 = buka(s2, { konfirmasi: () => false }); await tenang();
  assert.equal(t2.$('gKartu').hidden, false);
  assert.equal(t2.$('gBtn').hidden, false);
  assert.equal(t2.$('gBtn').textContent, 'Putuskan Google');
  await t2.$('gBtn').picu('click'); await tenang();
  assert.equal(s2.permintaan.some(p => p.body?.mode === 'putus'), false);
  const t2b = buka(s2, { konfirmasi: () => true }); await tenang();
  await t2b.$('gBtn').picu('click'); await tenang();
  assert.equal(s2.permintaan.some(p => p.body?.mode === 'putus'), true);
  assert.equal(t2b.$('gBtn').textContent, 'Hubungkan Google');
  await t2b.$('logout').picu('click'); await tenang();
  assert.equal(t2b.$('gKartu').hidden, true);

  const s3 = new Server({ akun: AKUN }); s3.google = { enabled: true, terhubung: true, sandi: false };
  const t3 = buka(s3); await tenang();
  assert.equal(t3.$('gKartu').hidden, false);
  assert.equal(t3.$('gStatus').textContent, 'Masuk lewat Google');
  assert.equal(t3.$('gBtn').hidden, true);
});
test('hasil Google batal dan status hubungkan menampilkan pesan', async () => {
  const s = new Server({ akun: AKUN }); s.google = { enabled: true, terhubung: true, sandi: true };
  const t0 = buka(s, { masuk: false, search: '?google=batal' }); await tenang();
  assert.deepEqual(t0.riwayat, ['/']);
  assert.match(t0.$('lockMsg').textContent, /batal/i);
  const t1 = buka(s, { search: '?google=batal' }); await tenang();
  assert.match(t1.$('toastT').textContent, /batal/i);
  const t2 = buka(s, { search: '?google=terhubung' }); await tenang();
  assert.equal(t2.$('toastT').textContent, 'Google terhubung');
  const t3 = buka(s, { search: '?google=dipakai' }); await tenang();
  assert.equal(t3.$('toastT').textContent, 'Akun Google ini sudah dipakai akun Cashlog lain');
  const t4 = buka(s, { search: '?google=sudah' }); await tenang();
  assert.equal(t4.$('toastT').textContent, 'Akun ini sudah terhubung ke Google lain');
});
test('masuk Google dicegah selama ada catatan yang hanya ada di memori', async () => {
  const s = new Server({ akun: AKUN }), ls = new Penyimpanan(); s.google = { enabled: true };
  const t = buka(s, { ls }); await tenang();
  ls.penuh = true; s.token.clear(); t.catat(1000, 'rawan'); await tenang();
  assert.equal(t.$('lock').hidden, false);
  await t.$('gMasuk').picu('click'); await tenang();
  assert.equal(t.pindah.length, 0); assert.match(t.$('lockMsg').textContent, /password/);
});
test('hasil login Google dipakai kalau sesi lama ternyata sudah berakhir', async () => {
  const s = new Server({ akun: AKUN }); s.google = { enabled: true, tiket: { username: 'ani' } }; s.token.clear();
  const t = buka(s, { search: '?google=masuk' }); await tenang();
  assert.equal(t.$('lock').hidden, true); assert.equal(t.ls.getItem('bukuUang.token'), 't-ani');
});
test('app.js baru tetap berjalan dengan index.html lama', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s, { tanpa: ['gMasuk', 'gInfo', 'passBox', 'gKartu', 'gStatus', 'gBtn'] }); await tenang();
  assert.match(t.$('total').textContent, /100\.000/);
});
