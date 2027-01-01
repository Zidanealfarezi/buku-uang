import assert from 'node:assert/strict';
import test from 'node:test';
import { Penyimpanan, Server, buka, tenang } from './bantu/aplikasi.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1';
const tawaran = () => { const e = { dicegah: 0, n: 0, preventDefault() { e.dicegah++; }, async prompt() { e.n++; }, userChoice: Promise.resolve({ outcome: 'dismissed' }) }; return e; };

test('Android: tombol muncul setelah ditawarkan browser, dan tiap tawaran dipakai sekali', async () => {
  const t = buka(new Server()); await tenang(); assert.equal(t.$('pasangK').hidden, true); assert.equal(t.$('pasangH').hidden, true);
  const e = tawaran(); await t.jendela.picu('beforeinstallprompt', e); assert.equal(e.dicegah, 1); assert.match(t.$('pasangK').innerHTML, />Pasang aplikasi</); assert.equal(t.$('pasangH').hidden, false);
  await t.klik({ pasang: '1' }); await t.klik({ pasang: '1' }); await tenang(); assert.equal(e.n, 1); assert.equal(t.$('pasangK').hidden, true);
  await t.jendela.picu('beforeinstallprompt', tawaran()); assert.equal(t.$('pasangK').hidden, false); await t.jendela.picu('appinstalled'); assert.equal(t.$('pasangK').hidden, true); assert.match(t.$('toastT').textContent, /terpasang/);
});
test('iPhone: langkah Safari, peringatan catatan belum terkirim, dan browser di dalam aplikasi', async () => {
  const s = new Server({ akun: { cash: { nama: 'Cash', awal: 1000, jenis: 'uang', urut: 1 } } }), t = buka(s, { nav: { userAgent: IPHONE } }); await tenang(); assert.match(t.$('pasangK').innerHTML, /Lihat caranya/);
  await t.klik({ pasang: '1' }); assert.match(t.$('dF').innerHTML, /Bagikan[^]*Tambah ke Layar Utama[^]*masuk lagi/); assert.doesNotMatch(t.$('dF').innerHTML, /belum terkirim/);
  s.online = false; await t.catat(500, 'x'); await tenang(); await t.klik({ pasang: '1' }); assert.match(t.$('dF').innerHTML, /1 perubahan belum terkirim/);
  const ig = buka(new Server(), { nav: { userAgent: IPHONE + ' Instagram 300.0' } }); await tenang(); await ig.klik({ pasang: '1' }); assert.match(ig.$('dF').innerHTML, /Buka di Safari/); assert.doesNotMatch(ig.$('dF').innerHTML, /Tambah ke Layar Utama/);
});
test('tidak ditawarkan kalau sudah terpasang, belum masuk, atau tidak didukung', async () => {
  for (const o of [{ nav: { userAgent: IPHONE, standalone: true } }, { nav: { userAgent: IPHONE }, tambahan: { matchMedia: () => ({ matches: true }) } }, { nav: { userAgent: IPHONE }, masuk: null }, { nav: { userAgent: 'Firefox' } }]) { const t = buka(new Server(), o); await tenang(); assert.equal(t.$('pasangK').hidden, true); assert.equal(t.$('pasangH').hidden, true); }
  const t = buka(new Server(), { nav: { userAgent: IPHONE } }); await tenang(); await t.$('logout').picu('click'); await tenang(); assert.equal(t.$('pasangK').hidden, true);
});
test('Nanti saja menutup ajakan di Beranda seterusnya, tetapi kartu di Dompet tetap ada', async () => {
  const ls = new Penyimpanan(), o = { ls, nav: { userAgent: IPHONE } }, t = buka(new Server(), o); await tenang(); await t.klik({ pasangnanti: '1' }); assert.equal(t.$('pasangH').hidden, true); assert.equal(t.$('pasangK').hidden, false);
  const u = buka(new Server(), o); await tenang(); assert.equal(u.$('pasangH').hidden, true); assert.equal(u.$('pasangK').hidden, false);
});
test('index.html lama tanpa tempatnya tetap berjalan', async () => { const t = buka(new Server(), { nav: { userAgent: IPHONE }, tanpa: ['pasangK', 'pasangH'] }); await tenang(); assert.equal(t.$('lock').hidden, true); });
