import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import '../struk.js';
import { Server, buka, tenang } from './bantu/aplikasi.mjs';

const uang = (nama, urut, x = {}) => ({ nama, awal: 1000000, jenis: 'uang', urut, ...x });
const AKUN = { cash: uang('Cash', 1), dana: uang('DANA', 2), bca: uang('Bank BCA', 3), spay: uang('ShopeePay', 4), ibu: uang('Ibu', 5, { jenis: 'titip' }) };
// Jumat, 1 Januari 2027 adalah hari libur; tes memakai Rabu, 10 Februari 2027.
const mulai = async (x = {}) => { const s = new Server({ akun: AKUN, ...x }), t = buka(s, { jam: '2027-02-10T12:00:00', tambahan: { parseStruk: globalThis.parseStruk } }); await tenang(); await t.$('addB').picu('click'); return { s, t }; };
const ketik = async (t, teks) => { t.$('cepat').value = teks; await t.$('cepat').picu('input'); };
const simpan = async (s, t) => { const lama = new Set(Object.keys(s.data.budi.tx)); await t.$('form').picu('submit'); await tenang(); const [x] = Object.entries(s.data.budi.tx).filter(([k]) => !lama.has(k)).map(([, v]) => v); return x; };
const catat = async (teks, x) => { const { s, t } = await mulai(x); await ketik(t, teks); return simpan(s, t); };
const cocok = async (teks, harap, x) => { const r = await catat(teks, x); assert.ok(r, teks + ': tidak tersimpan'); for (const k in harap) assert.equal(r[k], harap[k], `${teks} → ${k}`); };

test('kalimat biasa mengisi jumlah, keterangan, dompet, dan kategori', async () => {
  await cocok('nasi padang 15rb dana', { jenis: 'out', jml: 15000, ket: 'nasi padang', dari: 'dana', kat: 'Makan', tgl: '2027-02-10' });
  await cocok('Bensin 20.000 pakai bca', { jml: 20000, ket: 'Bensin', dari: 'bca', kat: 'Transport' });
  await cocok('15rb parkir', { jml: 15000, ket: 'parkir', dari: 'cash' });
  await cocok('sabun 12000 spay', { jml: 12000, ket: 'sabun', dari: 'spay', kat: 'Lainnya' });
  await cocok('kopi 18rb tunai', { dari: 'cash', ket: 'kopi', kat: 'Jajan' });
});
test('berbagai tulisan jumlah', async () => {
  for (const [teks, n] of [['a 15k', 15000], ['a 15 ribu', 15000], ['a 1,5jt', 1500000], ['a 1.5 juta', 1500000], ['a Rp15.000', 15000], ['a rp 500', 500], ['a 2jt 500rb', 2500000], ['a 1.250.000', 1250000], ['a 7,5rb', 7500], ['a 1.500rb', 1500000], ['a gocap', 50000], ['2 ayam 30rb', 30000], ['beras 5kg 70000', 70000], ['tv 4k 3jt', 3000000], ['pulsa 08123456789 50000', 50000], ['a 15rb.', 15000], ['a 15rb, b', 15000]]) await cocok(teks, { jml: n });
});
test('angka yang bukan uang tidak dianggap jumlah', async () => {
  const { t } = await mulai();
  for (const teks of ['kopi 2', 'beras 5kg', '08123456789', 'ketemu jam 7.30', 'kopi']) { await ketik(t, teks); assert.equal(t.$('amt').value, '', teks); assert.equal(t.$('save').disabled, true); }
});
test('tanggal', async () => {
  for (const [w, tgl] of [['kemarin', '2027-02-09'], ['kemarin lusa', '2027-02-08'], ['tadi pagi', '2027-02-10'], ['semalam', '2027-02-09'], ['3 hari lalu', '2027-02-07'], ['hari senin', '2027-02-08'], ['rabu lalu', '2027-02-03'], ['tgl 5', '2027-02-05'], ['tanggal 25', '2027-01-25'], ['5 jan', '2027-01-05'], ['20 desember', '2026-12-20'], ['tgl 3/2', '2027-02-03'], ['17 agustus 2025', '2025-08-17']]) await cocok(`soto ${w} 15rb`, { tgl, jml: 15000, ket: 'soto' });
  await cocok('tgl 31 soto 15rb', { tgl: '2027-01-31' }); await cocok('soto 30 feb 15rb', { tgl: '2027-02-10', jml: 15000 }); await cocok('sedekah jumat 20rb', { tgl: '2027-02-10', ket: 'sedekah jumat' });
});
test('uang masuk', async () => {
  await cocok('gaji 3jt bca', { jenis: 'in', jml: 3000000, ke: 'bca', kat: 'Gaji', ket: 'gaji' });
  await cocok('+50rb dari teman', { jenis: 'in', jml: 50000, ket: 'dari teman' }); await cocok('dapat uang 20rb', { jenis: 'in' }); await cocok('uang mingguan 200rb', { jenis: 'in', kat: 'Uang mingguan' });
  await cocok('bayar gaji tukang 500rb', { jenis: 'out', jml: 500000 }); await cocok('tiket masuk 20rb', { jenis: 'out' }); await cocok('masukan 20rb', { jenis: 'out' });
});
test('pindah uang antardompet', async () => {
  for (const [teks, dari, ke] of [['dana ke bca 100rb', 'dana', 'bca'], ['pindah 100rb dari bca ke cash', 'bca', 'cash'], ['topup dana 100rb dari bca', 'bca', 'dana'], ['topup dana pakai bca 100rb', 'bca', 'dana'], ['topup spay 100rb', 'cash', 'spay'], ['transfer ke bca 100rb', 'cash', 'bca'], ['tarik tunai 100rb bca', 'bca', 'cash'], ['tarik tunai 100rb', 'dana', 'cash']]) await cocok(teks, { jenis: 'mv', dari, ke, jml: 100000, ket: '' });
  await cocok('topup ff 20rb dana', { jenis: 'out', dari: 'dana', ket: 'topup ff' }); await cocok('transfer ke teman 20rb bca', { jenis: 'out', dari: 'bca', ket: 'transfer ke teman' });
  await cocok('topup cash 20rb', { jenis: 'mv', ke: 'cash', dari: 'dana' });
});
test('nama orang di dompet titipan hanya dipakai dengan kata depan', async () => {
  await cocok('kado ibu 50rb', { dari: 'cash', ket: 'kado ibu' }); await cocok('beras 50rb pakai ibu', { dari: 'ibu', ket: 'beras' });
});
test('kata yang cocok dengan dua dompet tidak ditebak', async () => {
  await cocok('soto 15rb bca', { dari: 'a', ket: 'soto bca' }, { akun: { a: uang('BCA utama', 1), b: uang('BCA jajan', 2) } });
  await cocok('soto 15rb bca jajan', { dari: 'b', ket: 'soto' }, { akun: { a: uang('BCA utama', 1), b: uang('BCA jajan', 2) } });
});
test('kategori mengikuti catatan sebelumnya', async () => {
  const c = (ket, kat, x) => ({ jenis: 'out', jml: 1, tgl: '2027-01-01', dari: 'cash', ket, kat, ts: 1, ...x });
  const tx = { a: c('Nasi padang', 'Jajan'), b: c('kos bulanan', 'Cicilan'), c: c('bayar listrik', 'Pulsa & data'), d: c('soto', 'Jajan', { netral: true }) };
  await cocok('nasi padang 15rb', { kat: 'Jajan' }, { tx }); await cocok('kos februari 500rb', { kat: 'Cicilan' }, { tx }); await cocok('bayar laundry 5rb', { kat: 'Lainnya' }, { tx }); await cocok('soto 5rb', { kat: 'Makan' }, { tx });
  await cocok('belanja mingguan 90rb', { kat: 'Belanja' }, { tx });
});
test('kolom yang diubah sendiri tidak ditimpa, yang lain ikut teks', async () => {
  const { s, t } = await mulai(); await ketik(t, 'soto 15rb');
  await t.$('amt').picu('input', { target: { value: '17000' } }); t.$('from').value = 'bca';
  await ketik(t, 'soto ayam 15rb dana kemarin'); const r = await simpan(s, t);
  assert.deepEqual([r.jml, r.dari, r.ket, r.tgl], [17000, 'bca', 'soto ayam', '2027-02-09']);
});
test('menghapus teks mengosongkan isi otomatis, dan form berikutnya bersih', async () => {
  const { s, t } = await mulai(); await ketik(t, 'gaji 3jt bca kemarin'); await ketik(t, '');
  assert.equal(t.$('amt').value, ''); assert.equal(t.$('note').value, ''); assert.equal(t.$('tgl').value, '2027-02-10'); assert.equal(t.$('toBox').hidden, true);
  await ketik(t, 'soto 15rb dana'); assert.equal((await simpan(s, t)).jenis, 'out');
  await t.$('addB').picu('click'); assert.equal(t.$('cepat').value, ''); assert.equal(t.$('note').value, '');
});
test('tidak tampil saat mengubah catatan, dan Enter tidak langsung menyimpan', async () => {
  const { s, t } = await mulai({ tx: { a: { jenis: 'out', jml: 5000, tgl: '2027-02-10', dari: 'cash', kat: 'Makan', ket: 'x', ts: 1 } } });
  assert.equal(t.$('cepatBox').hidden, false); let dicegah = 0; await t.$('cepat').picu('keydown', { key: 'Enter', preventDefault() { dicegah++; } });
  assert.equal(dicegah, 1); assert.equal(s.kirim().length, 0);
  await t.klik({ edit: 'a' }); assert.equal(t.$('cepatBox').hidden, true);
});
test('app.js baru tetap berjalan dengan index.html tanpa kolom catat cepat', async () => {
  const s = new Server({ akun: AKUN }), t = buka(s, { tanpa: ['cepat', 'cepatBox'] }); await tenang(); await t.catat(5000, 'biasa'); await tenang();
  assert.equal(Object.values(s.data.budi.tx)[0].ket, 'biasa');
});
test('HP tanpa lookbehind (iOS di bawah 16.4) hanya kehilangan kolom catat cepat', async () => {
  const sumber = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const nama of ['jml', 'isi', 'pindah']) assert.ok(sumber.includes(nama + ':new RegExp(String.raw`'), nama);
  const literal = sumber.split('\n').filter(b => !/^(?:\/\/|let RX=|  isi:|  pindah:|const KATA=)/.test(b)).join('\n');
  assert.doesNotMatch(literal, /\(\?<[!=]/, 'lookbehind harus dibuat lewat new RegExp di dalam try');
  class Lama extends RegExp { constructor(p, f) { if (String(p).includes('(?<')) throw new SyntaxError('invalid group specifier name'); super(p, f); } }
  const s = new Server({ akun: AKUN }), t = buka(s, { tambahan: { RegExp: Lama } }); await tenang(); await t.$('addB').picu('click');
  assert.equal(t.$('cepatBox').hidden, true); await t.catat(5000, 'biasa'); await tenang(); assert.equal(Object.values(s.data.budi.tx)[0].ket, 'biasa');
});
