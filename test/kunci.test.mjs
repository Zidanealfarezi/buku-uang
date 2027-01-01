import assert from 'node:assert/strict';
import { setTimeout as tunggu } from 'node:timers/promises';
import test from 'node:test';
import { Penyimpanan, Server, buka, tenang } from './bantu/aplikasi.mjs';

const AKUN = { cash: { nama: 'Cash', awal: 1000, jenis: 'uang', urut: 1 } }, PIN = '271946', K = 'bukuUang.kunci.budi';
const sampai = async (f, pesan) => { for (let i = 0; i < 300; i++) { if (f()) return; await tunggu(10); } assert.fail('tidak tercapai: ' + (pesan || f)); };
// Jam yang bisa dimajukan, dan sidik jari tiruan.
function alat({ bio = null, credentials } = {}) {
  const a = { jam: +new Date('2027-02-10T12:00:00'), minta: [] };
  a.Date = class extends Date { constructor(...x) { x.length ? super(...x) : super(a.jam); } static now() { return a.jam; } };
  const nav = { clipboard: { writeText: async () => {} } };
  if (bio) nav.credentials = credentials || { create: async o => (a.minta.push(['create', o]), { rawId: Uint8Array.from([1, 2, 255]).buffer }), get: async o => (a.minta.push(['get', o]), bio.hasil()) };
  a.tambahan = { Date: a.Date, navigator: nav, AbortController, ...(bio ? { PublicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => true } } : {}) };
  return a;
}
const jawabBio = (uv = 4, id = [1, 2, 255]) => { const d = new Uint8Array(37); d[32] = 1 | uv; return { rawId: Uint8Array.from(id).buffer, response: { authenticatorData: d.buffer } }; };
const isi = (ls) => JSON.parse(ls.getItem(K));
const ketik = (t, pin) => { t.$('pinI').value = pin; return t.$('pinI').picu('input'); };
const terkunci = t => !t.$('pinL').hidden && !t.$('pinF').hidden;
async function pasang(t, pin = PIN) { await t.$('pinB').picu('click'); await t.isiDialog({ baru: pin, ulang: pin }); await tenang(); }
async function siap(o = {}) { const a = alat(o), s = new Server({ akun: AKUN }), ls = new Penyimpanan(), opsi = { ls, tambahan: a.tambahan, ...o.buka }, t = buka(s, opsi); await tenang(); await pasang(t); return { a, s, ls, t, lagi: async () => { const x = buka(s, opsi); await tenang(); return x; } }; }
async function salah(t, ls) { const n = isi(ls).salah; await ketik(t, '000000'); await sampai(() => isi(ls).salah > n && t.$('pinI').value === ''); }
async function tampil(t, v) { const d = t.dok; d.visibilityState = v; await d.picu('visibilitychange'); await tenang(); }

test('PIN dipasang tanpa menyimpan angkanya, lalu diminta saat aplikasi dibuka lagi', async () => {
  const { ls, t, lagi, s } = await siap(); assert.equal(terkunci(t), false); assert.equal(t.$('pinB').textContent, 'Ganti PIN');
  const c = isi(ls); assert.match(c.hash, /^[0-9a-f]{64}$/); assert.match(c.garam, /^[0-9a-f]{32}$/); assert.ok(!ls.getItem(K).includes(PIN)); assert.ok(!JSON.stringify(s.permintaan).includes(PIN));
  const u = await lagi(); assert.equal(terkunci(u), true); await ketik(u, '27194'); await tenang(); assert.equal(isi(ls).salah, 0); assert.equal(terkunci(u), true);
  await ketik(u, PIN); await sampai(() => !terkunci(u)); assert.equal(isi(ls).salah, 0); assert.equal(u.$('pinL').hidden, true);
});
test('tanpa PIN, aplikasi terbuka seperti biasa', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang(); assert.equal(t.$('pinL').hidden, true); assert.equal(t.$('pKartu').hidden, false); assert.equal(t.$('pinX').hidden, true);
  await tampil(t, 'hidden'); assert.equal(t.$('pinL').hidden, true);
});
test('PIN lemah, tidak sama, atau bukan 6 angka ditolak', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s); await tenang(); await t.$('pinB').picu('click');
  for (const [v, p] of [[{ baru: '12345', ulang: '12345' }, /6 angka/], [{ baru: '111111', ulang: '111111' }, /mudah/], [{ baru: '123456', ulang: '123456' }, /mudah/], [{ baru: '654321', ulang: '654321' }, /mudah/], [{ baru: PIN, ulang: '271947' }, /tidak sama/]]) { await t.isiDialog(v); assert.match(t.$('pinP').textContent, p); }
  assert.equal(t.ls.getItem(K), null);
});
test('lima kali salah harus menunggu, jedanya bertambah, dan tetap berlaku setelah dibuka ulang', async () => {
  const { a, ls, lagi } = await siap(); let t = await lagi();
  for (let i = 1; i < 5; i++) { await salah(t, ls); assert.match(t.$('pinM').textContent, new RegExp(`Sisa ${5 - i} `)); }
  await salah(t, ls); assert.match(t.$('pinM').textContent, /30 detik/); assert.equal(t.$('pinI').disabled, true);
  t = await lagi(); assert.equal(t.$('pinI').disabled, true); await ketik(t, PIN); await tunggu(150); assert.equal(terkunci(t), true); assert.equal(isi(ls).salah, 5);
  a.jam += 31000; await t.jalankan(1000); assert.equal(t.$('pinI').disabled, false); await salah(t, ls); assert.match(t.$('pinM').textContent, /1 menit/);
  a.jam += 61000; await t.jalankan(1000); await ketik(t, PIN); await sampai(() => !terkunci(t)); assert.equal(isi(ls).salah, 0);
});
test('jam HP yang dimundurkan tidak membuat tunggu lebih lama dari jedanya', async () => {
  const { a, ls, lagi } = await siap(), t = await lagi(); for (let i = 0; i < 5; i++) await salah(t, ls);
  a.jam -= 9 * 864e5; const u = await lagi(); assert.match(u.$('pinM').textContent, /30 detik/);
  a.jam += 31000; await u.jalankan(1000); assert.equal(u.$('pinI').disabled, false);
});
test('percobaan dihitung sebelum PIN diperiksa dan saat penyimpanan penuh', async () => {
  const { ls, lagi } = await siap(), t = await lagi(); ketik(t, '000000'); assert.equal(isi(ls).salah, 1); await sampai(() => t.$('pinI').value === '');
  ls.penuh = true; for (let i = 0; i < 4; i++) { const m = t.$('pinM').textContent; await ketik(t, '000000'); await sampai(() => t.$('pinM').textContent !== m); }
  assert.equal(t.$('pinI').disabled, true);
});
test('isi ditutup saat ditinggal, dan terkunci hanya setelah lebih dari 1 menit', async () => {
  const { a, t } = await siap(); await t.$('addB').picu('click'); t.$('note').value = 'belum selesai';
  await tampil(t, 'hidden'); assert.equal(t.$('pinL').hidden, false); assert.equal(t.$('pinF').hidden, true); a.jam += 59000; await tampil(t, 'visible'); assert.equal(t.$('pinL').hidden, true);
  await tampil(t, 'hidden'); a.jam += 61000; await tampil(t, 'visible'); assert.equal(terkunci(t), true);
  await ketik(t, PIN); await sampai(() => !terkunci(t)); assert.equal(t.$('note').value, 'belum selesai'); assert.ok(t.$('addOv').classList.contains('show'));
});
test('lupa PIN: keluar, catatan belum terkirim tetap ada, PIN hilang hanya setelah masuk lagi', async () => {
  const { s, ls, lagi } = await siap(); let t = await lagi(); await ketik(t, PIN); await sampai(() => !terkunci(t)); s.online = false; await t.catat(500, 'tertunda'); await tenang();
  t = await lagi(); await t.$('pinLupa').picu('click'); await tenang(); assert.equal(terkunci(t), false); assert.equal(t.$('lock').hidden, false); assert.equal(ls.getItem('bukuUang.token'), null); assert.ok(ls.getItem(K));
  assert.equal(ls.kunci('bukuUang.op.budi:').length, 1); assert.doesNotMatch(t.$('total').textContent, /1\.000/);
  t = await lagi2(s, ls); assert.equal(t.$('lock').hidden, false); s.online = true; t.$('lUser').value = 'budi'; t.$('lPass').value = 'rahasia123'; await t.$('lockF').picu('submit'); await tenang();
  assert.equal(ls.getItem(K), null); assert.equal(terkunci(t), false); assert.match(t.$('toastT').textContent, /PIN dihapus/); assert.equal(Object.values(s.data.budi.tx)[0].ket, 'tertunda');
});
const lagi2 = async (s, ls) => { const t = buka(s, { ls, masuk: null }); await tenang(); return t; };
test('lupa PIN bisa dibatalkan dan aplikasi tetap terkunci', async () => {
  const { ls, lagi } = await siap({ buka: { konfirmasi: () => false } }), t = await lagi(); await t.$('pinLupa').picu('click'); assert.equal(terkunci(t), true); assert.ok(ls.getItem('bukuUang.token')); assert.equal(isi(ls).lupa, undefined);
});
test('keluar biasa mempertahankan PIN, dan hapus akun menghapusnya', async () => {
  const { s, ls, t, lagi } = await siap(); await t.$('logout').picu('click'); await tenang(); assert.ok(ls.getItem(K));
  t.$('lUser').value = 'budi'; t.$('lPass').value = 'rahasia123'; await t.$('lockF').picu('submit'); await tenang(); assert.equal(terkunci(t), false); assert.equal(terkunci(await lagi()), true);
  await t.$('hapusAkun').picu('click'); await t.isiDialog({ pw: 'rahasia123' }); await tenang(); assert.equal(s.data.budi, undefined); assert.equal(ls.getItem(K), null);
});
test('sesi yang habis saat terkunci menampilkan layar masuk, bukan kunci', async () => {
  const { s, lagi } = await siap(); s.token.clear(); const t = await lagi(); assert.equal(terkunci(t), false); assert.equal(t.$('lock').hidden, false);
});
test('ganti dan matikan PIN meminta PIN sekarang', async () => {
  const { ls, t } = await siap(), awal = isi(ls).hash; await t.$('pinB').picu('click'); await t.isiDialog({ lama: '999999', baru: '860317', ulang: '860317' }); assert.match(t.$('pinP').textContent, /PIN salah/); assert.equal(isi(ls).hash, awal);
  await t.isiDialog({ lama: PIN, baru: '860317', ulang: '860317' }); assert.notEqual(isi(ls).hash, awal); assert.equal(isi(ls).salah, 0);
  await t.$('pinX').picu('click'); await t.isiDialog({ lama: PIN }); assert.ok(ls.getItem(K)); await t.isiDialog({ lama: '860317' }); assert.equal(ls.getItem(K), null); assert.equal(t.$('pinX').hidden, true);
});
test('sidik jari membuka kunci hanya kalau HP memeriksa pemiliknya', async () => {
  const bio = { hasil: () => jawabBio() }, { a, ls, t, lagi } = await siap({ bio }); await tenang(); assert.equal(t.$('bioB').hidden, false); await t.$('bioB').picu('click'); await tenang(); assert.equal(isi(ls).bio, '0102ff');
  const o = a.minta[0][1].publicKey; assert.equal(o.authenticatorSelection.userVerification, 'required'); assert.equal(o.authenticatorSelection.authenticatorAttachment, 'platform');
  assert.equal(terkunci(await lagi()), false); assert.equal(a.minta.at(-1)[1].publicKey.userVerification, 'required');
  for (const h of [() => jawabBio(0), () => jawabBio(4, [9]), () => null, () => { throw new Error('NotAllowedError'); }]) { bio.hasil = h; const u = await lagi(); assert.equal(terkunci(u), true); await u.$('pinBio').picu('click'); await tenang(); assert.equal(terkunci(u), true); assert.match(u.$('pinM').textContent, /pakai PIN/); await ketik(u, PIN); await sampai(() => !terkunci(u)); }
  await t.$('bioB').picu('click'); assert.equal(isi(ls).bio, undefined); assert.ok(isi(ls).hash);
});
test('jawaban sidik jari yang terlambat tidak membuka kunci berikutnya', async () => {
  let lepas; const bio = { hasil: () => jawabBio() }, { a, t } = await siap({ bio }); await tenang(); await t.$('bioB').picu('click'); await tenang();
  bio.hasil = () => new Promise(r => { lepas ??= () => r(jawabBio()); }); await tampil(t, 'hidden'); a.jam += 61000; await tampil(t, 'visible'); assert.equal(terkunci(t), true);
  await ketik(t, PIN); await sampai(() => !terkunci(t)); await tampil(t, 'hidden'); a.jam += 61000; await tampil(t, 'visible'); lepas(); await tenang(); assert.equal(terkunci(t), true);
});
test('index.html lama tanpa kartu kunci tetap meminta PIN', async () => {
  const { s, ls } = await siap(), t = buka(s, { ls, tanpa: ['pKartu', 'pStatus', 'pinB', 'bioB', 'pinX'] }); await tenang(); assert.equal(terkunci(t), true); await ketik(t, PIN); await sampai(() => !terkunci(t));
});
test('PIN yang dipasang di tab lain juga mengunci tab yang sedang ditinggal', async () => {
  const a = alat(), s = new Server({ akun: AKUN }), ls = new Penyimpanan(), o = { ls, tambahan: a.tambahan }, t1 = buka(s, o), t2 = buka(s, o); await tenang(); await tampil(t2, 'hidden'); await pasang(t1); a.jam += 61000; await tampil(t2, 'visible'); assert.equal(terkunci(t2), true); assert.equal(terkunci(t1), false);
});
test('PIN yang selesai diperiksa saat aplikasi sudah ditinggal tidak membuka penutupnya', async () => {
  const { lagi } = await siap(), t = await lagi(); await ketik(t, PIN); t.dok.visibilityState = 'hidden'; await t.dok.picu('visibilitychange'); await sampai(() => t.$('pinF').hidden); assert.equal(t.$('pinL').hidden, false); await tampil(t, 'visible'); assert.equal(t.$('pinL').hidden, true);
});
test('PIN yang diganti di tab lain saat diperiksa tidak diterima', async () => {
  const { ls, lagi } = await siap(), t = await lagi(); await ketik(t, PIN); ls.setItem(K, JSON.stringify({ ...isi(ls), hash: 'x' })); await sampai(() => /diganti/.test(t.$('pinM').textContent)); assert.equal(terkunci(t), true);
});
test('menutup dialog membatalkan perubahan PIN yang sedang diperiksa', async () => {
  const { ls, t } = await siap(), awal = isi(ls).hash; await t.$('pinX').picu('click'); let p = t.isiDialog({ lama: PIN }); await t.$('dX').picu('click'); await p; assert.ok(ls.getItem(K));
  await t.$('pinB').picu('click'); p = t.isiDialog({ lama: PIN, baru: '860317', ulang: '860317' }); await t.$('dX').picu('click'); await t.klik({ edit: 'tidak-ada' }); await p; assert.equal(isi(ls).hash, awal);
});
test('lupa PIN ditahan selama ada catatan yang hanya ada di memori, dan memperingatkan isian yang belum disimpan', async () => {
  const tanya = [], { a, s, ls, t } = await siap({ buka: { konfirmasi: x => { tanya.push(x); return false; } } }); s.online = false; ls.penuh = true; await t.catat(500, 'memori'); await tenang(); await t.$('addB').picu('click');
  await tampil(t, 'hidden'); a.jam += 61000; await tampil(t, 'visible'); await t.$('pinLupa').picu('click'); assert.match(t.$('pinM').textContent, /Sambungkan internet/); assert.equal(tanya.length, 0); assert.ok(ls.getItem('bukuUang.token'));
  s.online = true; ls.penuh = false; await t.$('pinLupa').picu('click'); await tenang(); await t.$('pinLupa').picu('click'); assert.match(tanya[0], /Isian yang belum disimpan/); assert.equal(Object.values(s.data.budi.tx)[0].ket, 'memori');
});
test('ukuran pengaturan PIN tidak bertambah saat salah, jadi jeda tetap tersimpan di penyimpanan penuh', async () => {
  const { ls, lagi } = await siap(), n = ls.getItem(K).length, t = await lagi(); for (let i = 0; i < 5; i++) { await salah(t, ls); assert.equal(ls.getItem(K).length, n); }
});
test('sidik jari yang gagal disimpan tidak ditandai aktif', async () => {
  const { ls, t } = await siap({ bio: { hasil: () => jawabBio() } }); await tenang(); ls.penuh = true; await t.$('bioB').picu('click'); await tenang(); assert.match(t.$('toastT').textContent, /Belum tersimpan/); assert.match(t.$('bioB').textContent, /^Pakai/);
});
