import assert from 'node:assert/strict';
import test from 'node:test';
import { Penyimpanan, Server, buka, tenang } from './bantu/aplikasi.mjs';

const AKUN = { cash: { nama: 'Cash', awal: 1000000, jenis: 'uang', urut: 1 }, tab: { nama: 'Tabungan', awal: 500000, jenis: 'uang', urut: 2 } };
const HP = { nama: 'HP baru', jml: 3000000, akun: 'tab', ts: 1 };
const masuk = (tgl, jml, x = {}) => ({ jenis: 'mv', jml, tgl, dari: 'cash', ke: 'tab', ts: 1, ...x });
const mulai = async (x = {}, jam = '2027-03-01') => { const s = new Server({ akun: AKUN, atur: { 'target-a': HP }, ...x }), t = buka(s, { jam: jam + 'T12:00:00' }); await tenang(); return { s, t, h: t.$('tgtList').innerHTML }; };
const target = s => Object.entries(s.data.budi.atur).filter(([k]) => k.startsWith('target-'));

test('kemajuan mengikuti saldo dompet dan tampil di Beranda', async () => {
  const { t, h } = await mulai({ tx: { a: masuk('2027-02-28', 250000) } });
  assert.match(h, /HP baru/); assert.match(h, /Rp750\.000 dari Rp3\.000\.000<[^]*25% · disimpan di Tabungan/); assert.match(h, /width:25%/); assert.match(h, /setelah 2 minggu/);
  assert.match(t.$('tgtHome').innerHTML, /HP baru/);
  const kosong = await mulai({ atur: {} }); assert.equal(kosong.t.$('tgtHome').innerHTML, ''); assert.match(kosong.h, /Misalnya/);
});
test('perkiraan memakai rata-rata 90 hari terakhir, termasuk uang yang diambil lagi', async () => {
  // 30 hari: +600.000 - 300.000 = 10.000 per hari. Kurang 2.200.000 = 220 hari sejak 1 Maret.
  const { h } = await mulai({ tx: { a: masuk('2027-01-30', 600000), b: masuk('2027-02-20', 300000, { dari: 'tab', ke: 'cash' }), nanti: masuk('2027-03-05', 0) } });
  assert.match(h, /Perkiraan tercapai Oktober 2027/);
  // Setoran lama di luar 90 hari tidak dihitung sebagai laju.
  assert.match((await mulai({ tx: { a: masuk('2026-06-01', 600000) } })).h, /belum bertambah/);
  assert.match((await mulai({ tx: { a: masuk('2027-01-30', 1000) } })).h, /lebih dari 10 tahun/);
});
test('tenggat: cicilan per bulan, hari terakhir, lewat, dan tercapai', async () => {
  const g = (tgl, jml = 3000000) => mulai({ atur: { 'target-a': { ...HP, jml, tgl } } });
  assert.match((await g('2027-12-31')).h, /Sisihkan Rp250\.000 per bulan sampai 31 Des/);
  assert.match((await g('2027-03-11')).h, /Kurang Rp2\.500\.000, tenggat 10 hari lagi/); assert.match((await g('2027-03-01')).h, /tenggat hari ini/);
  assert.match((await g('2027-02-27')).h, /Lewat 2 hari dari tenggat 27 Feb/);
  const jadi = (await g('2027-02-27', 500000)).h; assert.match(jadi, /100%/); assert.match(jadi, /Tercapai/); assert.doesNotMatch(jadi, /Lewat|data-tabung/);
});
test('sisa aman tidak menghitung dompet tabungan, kecuali itu satu-satunya dompet', async () => {
  const rutin = { a: { nama: 'Kos', jml: 100000, jenis: 'out', kat: 'Lainnya', akun: 'tab', tiap: 'bulan', hari: 5, mulai: '2027-03-01', log: {} } };
  const { t } = await mulai({ rutin }, '2027-03-22');
  assert.match(t.$('aman').innerHTML, /Rp100\.000<\/b> per hari/); assert.match(t.$('aman').innerHTML, /tabungan Rp500\.000 tidak dihitung/); assert.match(t.$('total').textContent, /1\.500\.000/);
  const satu = await mulai({ akun: { tab: AKUN.tab } }, '2027-03-22');
  assert.match(satu.t.$('aman').innerHTML, /Rp50\.000<\/b> per hari/); assert.doesNotMatch(satu.h, /data-tabung/);
});
test('membuat, mengubah, dan menghapus target', async () => {
  const { s, t } = await mulai({ atur: {} });
  await t.$('addTgt').picu('click'); const isi = { nama: ' Liburan ', jml: '2.000.000', akun: 'tab', tgl: '2027-08-01' };
  for (const x of [{ nama: ' ' }, { jml: '0' }, { tgl: '2027-02-01' }, { akun: 'hilang' }]) await t.isiDialog({ ...isi, ...x });
  await tenang(); assert.equal(target(s).length, 0);
  await t.isiDialog(isi); await tenang(); const [[id, g]] = target(s);
  assert.deepEqual([g.nama, g.jml, g.akun, g.tgl], ['Liburan', 2000000, 'tab', '2027-08-01']);
  await t.klik({ tgt: id }); await t.isiDialog({ ...isi, nama: 'Liburan', jml: '1.000.000', tgl: '' }); await tenang();
  assert.equal(target(s).length, 1); assert.equal(target(s)[0][1].jml, 1000000); assert.equal('tgl' in target(s)[0][1], false);
  await t.klik({ tgt: id }); await t.hapusDialog(); await tenang(); assert.equal(target(s).length, 0);
});
test('satu dompet hanya untuk satu target', async () => {
  const { t } = await mulai(); await t.$('addTgt').picu('click');
  assert.match(t.$('dF').innerHTML, /value="cash"/); assert.doesNotMatch(t.$('dF').innerHTML, /value="tab"/);
  const penuh = await mulai({ akun: { tab: AKUN.tab } }); await penuh.t.$('addTgt').picu('click'); assert.match(penuh.t.$('toastT').textContent, /dompet baru/);
});
test('tombol Tabung memindahkan uang ke dompet target', async () => {
  const ls = new Penyimpanan(), s = new Server({ akun: AKUN, atur: { 'target-a': HP } }), t = buka(s, { ls }); await tenang();
  t.$('from').value = 'tab'; await t.klik({ tabung: 'tab' });
  t.$('amt').picu('input', { target: { value: '50000' } }); await t.$('form').picu('submit'); await tenang();
  const [x] = Object.values(s.data.budi.tx); assert.deepEqual([x.jenis, x.dari, x.ke, x.jml], ['mv', 'cash', 'tab', 50000]);
});
test('dua perangkat menambah target bersamaan tanpa saling menimpa', async () => {
  const s = new Server({ akun: AKUN }), a = buka(s), b = buka(s, { ls: new Penyimpanan() }); await tenang(); s.online = false;
  for (const [t, akun] of [[a, 'cash'], [b, 'tab']]) { await t.$('addTgt').picu('click'); await t.isiDialog({ nama: akun, jml: '1000', akun, tgl: '' }); }
  s.online = true; await a.jendela.picu('online'); await b.jendela.picu('online'); await tenang(); assert.equal(target(s).length, 2);
});
test('dompet yang terhapus dan nama berisi HTML aman ditampilkan', async () => {
  const { h } = await mulai({ atur: { 'target-a': { ...HP, nama: '<img src=x>', akun: 'hilang' } } });
  assert.match(h, /sudah dihapus/); assert.doesNotMatch(h, /<img|NaN/);
});
test('app.js baru tetap berjalan dengan index.html tanpa kartu target', async () => {
  const t = buka(new Server({ akun: AKUN }), { tanpa: ['tgtList', 'tgtHome', 'addTgt'] }); await tenang(); assert.match(t.$('total').textContent, /1\.500\.000/);
});
