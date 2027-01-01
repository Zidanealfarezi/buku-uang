import assert from 'node:assert/strict';
import test from 'node:test';
import { Server, buka, tenang } from './bantu/aplikasi.mjs';

const AKUN = { cash: { nama: 'Cash', awal: 1000000, jenis: 'uang', urut: 1 }, dana: { nama: 'DANA', awal: 0, jenis: 'uang', urut: 2 } };
const MAKAN = { jenis: 'out', jml: 200000, tgl: '2027-02-09', dari: 'cash', kat: 'Makan', ket: 'Makan bareng', ts: 5 };
const mulai = async (x = {}) => { const s = new Server({ akun: AKUN, tx: { m: MAKAN }, ...x }), t = buka(s, { jam: '2027-02-10T12:00:00' }); await tenang(); return { s, t, d: () => s.data.budi }; };
const bagi = async (t, v) => { await t.klik({ edit: 'm' }); await t.$('bagiB').picu('click'); await t.isiDialog(v); await tenang(); };
const pinjam = d => Object.entries(d.tx).find(([, x]) => x.bagiDari);
const teman = d => Object.fromEntries(Object.values(d.hutang).map(h => [h.app, h.jml]));
const idTeman = (d, n) => Object.entries(d.hutang).find(([, h]) => h.app === n)[0];
const buka2 = t => t.$('ov').classList.contains('show');

test('dibagi rata: laporan hanya bagian sendiri, saldo tetap berkurang penuh, teman jadi piutang', async () => {
  const { t, d } = await mulai(); await bagi(t, { nama: 'Andi, Budi dan Cici' });
  assert.equal(d().tx.m.jml, 50000); assert.deepEqual(teman(d()), { Andi: 50000, Budi: 50000, Cici: 50000 });
  const [, p] = pinjam(d()); assert.deepEqual([p.jml, p.netral, p.dari, p.tgl], [150000, true, 'cash', '2027-02-09']);
  assert.match(t.$('total').textContent, /800\.000/); assert.match(t.$('tiles').innerHTML, /Keluar Februari<b>Rp50\.000/); assert.match(t.$('titip').textContent, /150\.000/);
  assert.match(t.$('cats2').innerHTML, /Makan<\/span><span>Rp50\.000/); assert.ok(buka2(t)); assert.match(t.$('dF').innerHTML, /Bagianmu/);
  for (const h of Object.values(d().hutang)) assert.deepEqual([h.arah, h.ket, h.tgl], ['mereka', 'Makan bareng 9 Feb', '']);
});
test('pembulatan: selisih ikut bagian sendiri dan totalnya selalu pas', async () => {
  for (const [jml, nama, tiap, aku] of [[200000, 'A, B', 66600, 66800], [100, 'A, B', 33, 34], [100001, 'A', 50000, 50001]]) {
    const { t, d } = await mulai({ tx: { m: { ...MAKAN, jml } } }); await bagi(t, { nama });
    assert.equal(d().tx.m.jml, aku); assert.ok(Object.values(d().hutang).every(h => h.jml === tiap)); assert.equal(d().tx.m.jml + pinjam(d())[1].jml, jml);
  }
});
test('bagian bisa diubah, nama ganda digabung, isian salah ditolak', async () => {
  const { s, t, d } = await mulai(); const awal = s.kirim().length;
  for (const v of [{ nama: ' , ' }, { nama: 'A, B', b0: '150.000', b1: '60.000' }, { nama: 'A', b0: '200.000' }, { nama: 'A, B', b0: '0', b1: '10.000' }]) { await bagi(t, v); assert.ok(buka2(t)); }
  assert.equal(s.kirim().length, awal);
  await bagi(t, { nama: 'Andi, andi, Budi', b0: '120.000', b1: '30.000' }); assert.deepEqual(teman(d()), { Andi: 120000, Budi: 30000 }); assert.equal(d().tx.m.jml, 50000);
});
test('daftar bagian mengikuti nama dan mempertahankan angka yang diubah', async () => {
  const { t } = await mulai({ hutang: { x: { app: 'Dedi', jml: 1, arah: 'mereka' } } }); await t.klik({ edit: 'm' }); await t.$('bagiB').picu('click');
  const ketik = (id, value, dataset = {}) => { const e = id ? t.$(id) : { dataset }; e.value = value; return t.$('dF').picu('input', { target: id ? Object.assign(e, { id }) : e }); };
  await ketik('bagiN', 'Andi'); assert.match(t.$('bagiL').innerHTML, /value="100\.000"/); assert.match(t.$('bagiS').textContent, /Bagianmu Rp100\.000/);
  await ketik('', '20.000', { nama: 'andi' }); assert.match(t.$('bagiS').textContent, /Bagianmu Rp180\.000/);
  await t.klik({ teman: 'Dedi' }); assert.equal(t.$('bagiN').value, 'Andi, Dedi'); assert.match(t.$('bagiL').innerHTML, /value="20\.000"[^]*value="66\.600"/);
  await ketik('bagiN', '<img>'); assert.doesNotMatch(t.$('bagiL').innerHTML, /<img>/);
});
test('teman membayar: saldo kembali, pemasukan tidak bertambah, tagihan yang disalin tinggal yang belum', async () => {
  const { t, d } = await mulai(); await bagi(t, { nama: 'Andi, Budi, Cici' });
  await t.klik({ pay: idTeman(d(), 'Andi') }); await t.isiDialog({ n: '50.000', akun: 'dana', tgl: '2027-02-10' }); await tenang();
  assert.match(t.$('total').textContent, /850\.000/); assert.match(t.$('tiles').innerHTML, /Masuk Februari<b>Rp0/);
  await t.klik({ edit: 'm' }); assert.equal(t.$('bagiB').textContent, 'Lihat pembagian'); await t.$('bagiB').picu('click'); assert.match(t.$('dF').innerHTML, /Lunas Rp50\.000/);
  await t.klik({ bagisalin: 'm' }); await tenang(); assert.deepEqual(t.salinan, ['Makan bareng, 9 Feb (total Rp200.000)\nBudi: Rp50.000\nCici: Rp50.000']); assert.equal(t.$('toastT').textContent, 'Tagihan disalin');
  await t.klik({ bagibatal: 'm' }); await tenang(); assert.match(t.$('toastT').textContent, /sudah ada teman/i); assert.ok(pinjam(d()));
  await t.klik({ edit: 'm' }); await t.$('delB').picu('click'); await tenang(); assert.ok(d().tx.m && pinjam(d()));
});
test('batalkan pembagian mengembalikan catatan semula, dan bisa diurungkan', async () => {
  const { t, d } = await mulai(); await bagi(t, { nama: 'Andi' }); await t.klik({ bagibatal: 'm' }); await tenang();
  assert.deepEqual(d().tx, { m: MAKAN }); assert.deepEqual(d().hutang, {});
  await t.$('toastB').picu('click'); await tenang(); assert.equal(d().tx.m.jml, 100000); assert.ok(pinjam(d())); assert.deepEqual(teman(d()), { Andi: 100000 });
});
test('menghapus catatan asal ikut menghapus pinjaman dan piutangnya, lalu bisa dibatalkan', async () => {
  const { t, d } = await mulai({ hutang: { lain: { app: 'Eka', jml: 7, arah: 'mereka' } } }); await bagi(t, { nama: 'Andi' });
  await t.klik({ edit: 'm' }); await t.$('delB').picu('click'); await tenang(); assert.deepEqual(d().tx, {}); assert.deepEqual(teman(d()), { Eka: 7 });
  await t.$('toastB').picu('click'); await tenang(); assert.equal(Object.keys(d().tx).length, 2); assert.deepEqual(teman(d()), { Eka: 7, Andi: 100000 });
});
test('mengganti dompet dan tanggal catatan asal ikut mengubah bagian teman', async () => {
  const { t, d } = await mulai(); await bagi(t, { nama: 'Andi' }); await t.klik({ edit: 'm' }); assert.equal(t.$('seg').hidden, true);
  t.$('from').value = 'dana'; t.$('tgl').value = '2027-02-08'; await t.$('form').picu('submit'); await tenang();
  const [, p] = pinjam(d()); assert.deepEqual([p.dari, p.tgl, p.jml], ['dana', '2027-02-08', 100000]);
});
test('bagian teman di riwayat membuka pembagian, bukan form ubah', async () => {
  const { t, d } = await mulai(); await bagi(t, { nama: 'Andi' }); await t.$('dX').picu('click'); await t.klik({ edit: pinjam(d())[0] });
  assert.equal(t.$('dT').textContent, 'Pembagian'); assert.equal(t.$('addOv').classList.contains('show'), false);
});
test('tombol hanya untuk pengeluaran biasa, dan perubahan harus disimpan dulu', async () => {
  const x = (o) => ({ ...MAKAN, ...o }), { t } = await mulai({ tx: { m: MAKAN, a: x({ jenis: 'in', ke: 'cash' }), b: x({ netral: true }), c: x({ hut: 'h' }), e: x({ paket: 'p' }), f: x({ jml: 0 }) } });
  for (const k of ['a', 'b', 'c', 'e', 'f']) { await t.klik({ edit: k }); assert.equal(t.$('bagiB').hidden, true, k); }
  await t.$('addB').picu('click'); assert.equal(t.$('bagiB').hidden, true);
  await t.klik({ edit: 'm' }); assert.equal(t.$('bagiB').hidden, false); await t.$('amt').picu('input', { target: { value: '1' } }); await t.$('bagiB').picu('click'); assert.match(t.$('toastT').textContent, /Simpan perubahannya/);
});
test('app.js baru tetap berjalan dengan index.html tanpa tombol bagi tagihan', async () => {
  const s = new Server({ akun: AKUN, tx: { m: MAKAN } }), t = buka(s, { tanpa: ['bagiB'] }); await tenang(); await t.klik({ edit: 'm' }); await t.$('form').picu('submit'); await tenang(); assert.equal(s.data.budi.tx.m.jml, 200000);
});
