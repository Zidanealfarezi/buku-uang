import assert from 'node:assert/strict';
import test from 'node:test';
import { Server, buka, tenang } from './bantu/aplikasi.mjs';

const AKUN = { cash: { nama: 'Cash', awal: 5000000, jenis: 'uang', urut: 1 } };
const keluar = (tgl, jml, kat = 'Makan', x = {}) => ({ jenis: 'out', jml, tgl, kat, dari: 'cash', ket: '', ts: 1, ...x });
const mulai = async (tx, jam, batas) => { const s = new Server({ akun: AKUN, tx: Object.fromEntries(tx.map((t, i) => ['t' + i, t])), ...(batas ? { atur: { batas } } : {}) }), t = buka(s, { jam: jam + 'T12:00:00' }); await tenang(); return t; };
const baris = (t, k) => t.$('cats2').innerHTML.split('</button>').find(x => x.includes(`data-batas="${k}"`));
const geserBulan = t => t.$('pPrev').picu('click');
const teks = h => h.replace(/<[^>]+>/g, '');

test('bulan berjalan dibandingkan sampai tanggal yang sama', async () => {
  const t = await mulai([keluar('2027-02-10', 300000), keluar('2027-02-05', 50000, 'Jajan'), keluar('2027-01-10', 100000), keluar('2027-01-11', 900000), keluar('2027-01-01', 80000, 'Jajan')], '2027-02-10');
  assert.match(t.$('sum').innerHTML, /Sampai tanggal 10, keluar Rp170\.000 lebih banyak dari bulan lalu/);
  assert.match(baris(t, 'Makan'), /Naik Rp200\.000 dari bulan lalu/); assert.match(baris(t, 'Jajan'), /Turun Rp30\.000 dari bulan lalu/);
});
test('catatan bertanggal nanti tidak ikut dibandingkan', async () => {
  const t = await mulai([keluar('2027-02-10', 100000), keluar('2027-02-20', 700000), keluar('2027-01-10', 60000)], '2027-02-10');
  assert.match(baris(t, 'Makan'), /Naik Rp40\.000/); assert.match(baris(t, 'Makan'), /Rp800\.000/);
});
test('bulan yang sudah selesai dan hari terakhir bulan dibandingkan penuh', async () => {
  const tx = [keluar('2027-02-28', 100000), keluar('2027-01-31', 500000), keluar('2026-12-31', 450000)], t = await mulai(tx, '2027-02-28');
  assert.match(t.$('sum').innerHTML, />Keluar Rp400\.000 lebih sedikit dari bulan lalu/);
  await geserBulan(t); assert.match(t.$('sum').innerHTML, />Keluar Rp50\.000 lebih banyak dari bulan lalu/); assert.match(baris(t, 'Makan'), /Naik Rp50\.000/);
});
test('tahun berjalan dibandingkan sampai tanggal yang sama tahun lalu', async () => {
  const t = await mulai([keluar('2027-03-01', 100000), keluar('2026-03-10', 70000), keluar('2026-03-11', 900000)], '2027-03-10');
  await t.$('perSeg').picu('click', { target: { closest: () => ({ dataset: { p: 'tahun' } }) } });
  assert.match(t.$('sum').innerHTML, /Sampai 10 Mar, keluar Rp30\.000 lebih banyak dari tahun lalu/); assert.match(baris(t, 'Makan'), /Naik Rp30\.000 dari tahun lalu/);
});
test('tanpa pembanding atau tanpa selisih, tidak ada keterangan', async () => {
  const a = await mulai([keluar('2027-02-10', 300000)], '2027-02-10'); assert.doesNotMatch(a.$('sum').innerHTML, /bulan lalu/); assert.doesNotMatch(a.$('cats2').innerHTML, /bulan lalu/);
  const b = await mulai([keluar('2027-02-10', 300000), keluar('2027-01-10', 300000)], '2027-02-10'); assert.match(b.$('sum').innerHTML, /sama dengan bulan lalu/); assert.doesNotMatch(baris(b, 'Makan'), /bulan lalu/);
});

test('Beranda memperingatkan batas yang terpakai 80% atau lebih, yang terparah dulu', async () => {
  const t = await mulai([keluar('2027-02-01', 80000), keluar('2027-02-01', 120000, 'Jajan'), keluar('2027-02-01', 79000, 'Belanja'), keluar('2027-02-01', 100000, 'Cicilan'), keluar('2027-01-30', 999000, 'Transport'), keluar('2027-02-02', 999000, 'Transport', { netral: true })],
    '2027-02-10', { Makan: 100000, Jajan: 100000, Belanja: 100000, Cicilan: 100000, Transport: 100000, Lainnya: 0 });
  const h = t.$('todo').innerHTML;
  assert.deepEqual(h.match(/Batas [^<]+/g), ['Batas Jajan lewat Rp20.000', 'Batas Cicilan sudah habis', 'Batas Makan tinggal Rp20.000']);
  await geserBulan(t); await t.klik({ lapor: '' }); assert.equal(t.$('pT').textContent, 'Februari 2027'); assert.equal(t.$('v-stat').hidden, false);
});
test('nama kategori di peringatan tidak masuk sebagai HTML', async () => {
  const t = await mulai([keluar('2027-02-01', 90000, '<img>')], '2027-02-10', { '<img>': 100000 });
  assert.doesNotMatch(t.$('todo').innerHTML, /<img>/); assert.match(t.$('todo').innerHTML, /&lt;img&gt;/);
});
test('mencatat pengeluaran memberi tahu sisa batas kategori itu saja', async () => {
  const t = await mulai([keluar('2027-02-01', 70000), keluar('2027-02-01', 95000, 'Jajan')], '2027-02-10', { Makan: 100000, Jajan: 100000 });
  await t.catat(5000); assert.equal(t.$('toastT').textContent, 'Tersimpan');
  await t.catat(10000); assert.equal(t.$('toastT').textContent, 'Tersimpan. Batas Makan tinggal Rp15.000');
  await t.catat(20000); assert.equal(t.$('toastT').textContent, 'Tersimpan. Batas Makan lewat Rp5.000');
  t.$('addB').picu('click'); t.$('amt').picu('input', { target: { value: '5000' } }); t.$('tgl').value = '2027-01-31'; await t.$('form').picu('submit');
  assert.equal(t.$('toastT').textContent, 'Tersimpan', 'catatan bulan lalu tidak memengaruhi batas bulan ini');
  assert.ok(teks(t.$('todo').innerHTML).includes('Terpakai Rp105.000 dari Rp100.000'));
});
