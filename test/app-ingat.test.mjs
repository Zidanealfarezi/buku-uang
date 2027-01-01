import assert from 'node:assert/strict';
import test from 'node:test';
import { Penyimpanan, Server, buka, isi, tenang } from './bantu/aplikasi.mjs';

function buatSub(endpoint, key) {
  const buf = key ? (ArrayBuffer.isView(key) ? key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) : key) : null;
  return {
    endpoint,
    options: buf ? { userVisibleOnly: true, applicationServerKey: buf } : {},
    toJSON() {
      const akhiran = endpoint.slice(-4);
      return { endpoint, keys: { p256dh: 'p256dh_' + akhiran, auth: 'auth_' + akhiran } };
    },
    async unsubscribe() { return true; }
  };
}

function buatPush({ izin = 'default', hasilIzin = 'granted', subAwal = null } = {}) {
  const log = [], pesanSW = [];
  let sub = subAwal, n = 0;
  const bungkus = s => {
    const asli = s.unsubscribe.bind(s);
    s.unsubscribe = async () => {
      log.push({ aksi: 'unsubscribe', endpoint: s.endpoint });
      const r = await asli();
      if (sub?.endpoint === s.endpoint) sub = null;
      return r;
    };
    return s;
  };
  if (sub) bungkus(sub);
  const reg = {
    pushManager: {
      async getSubscription() { return sub; },
      async subscribe(opts) {
        log.push({ aksi: 'subscribe', opts });
        sub = bungkus(buatSub(`https://fcm.googleapis.com/fcm/send/ep-${++n}`, opts.applicationServerKey));
        return sub;
      }
    }
  };
  const serviceWorker = {
    async register() { return reg; },
    async getRegistration() { return reg; },
    ready: Promise.resolve(reg),
    addEventListener(ev, fn) { if (ev === 'message') pesanSW.push(fn); }
  };
  const Notification = {
    get permission() { return izin; },
    async requestPermission() {
      log.push({ aksi: 'requestPermission' });
      izin = hasilIzin;
      return izin;
    }
  };
  return {
    log, reg,
    get sub() { return sub; },
    set sub(v) { sub = v ? bungkus(v) : null; },
    setIzin(v) { izin = v; },
    kirimPesan(data) { return Promise.all(pesanSW.map(f => f({ data }))); },
    nav: { serviceWorker },
    tambahan: { Notification, PushManager: function PushManager() {} }
  };
}

test('alur pasang, kirim contoh (200/429/404), dan matikan dengan requestPermission sinkron serta kunci Uint8Array', async () => {
  const server = new Server();
  const bytesKunci = new Uint8Array(65);
  bytesKunci.set([4, 0xfb, 0xff, 0xfe, 0xef, 0xbf, 0xfc, 1, 2, 3]);
  server.kunciIngat = Buffer.from(bytesKunci).toString('base64url');
  assert.ok(server.kunciIngat.includes('-') && server.kunciIngat.includes('_'));

  const push = buatPush({ izin: 'default' });
  const tab = buka(server, { nav: push.nav, tambahan: push.tambahan });
  await tenang();

  assert.equal(tab.$('iKartu').hidden, false);
  assert.equal(tab.$('ingatB').hidden, false);
  assert.equal(tab.$('ingatB').textContent, 'Aktifkan pengingat');
  assert.equal(tab.$('ingatUji').hidden, true);

  // requestPermission harus dipanggil langsung di dalam klik sebelum await jaringan apa pun.
  let sinkron = false, selesaiIzin;
  push.tambahan.Notification.requestPermission = () => {
    sinkron = true;
    assert.equal(server.ingatReq().length, 0);
    push.log.push({ aksi: 'requestPermission' });
    return new Promise(r => { selesaiIzin = r; });
  };

  const klik = tab.$('ingatB').picu('click');
  assert.equal(sinkron, true);
  assert.equal(server.ingatReq().length, 0);
  push.setIzin('granted');
  selesaiIzin('granted');
  await klik;
  await tenang();

  assert.deepEqual(push.log.map(x => x.aksi), ['requestPermission', 'subscribe']);
  const opts = push.log[1].opts;
  assert.equal(opts.userVisibleOnly, true);
  assert.equal(Object.prototype.toString.call(opts.applicationServerKey), '[object Uint8Array]');
  assert.deepEqual([...opts.applicationServerKey], [...bytesKunci]);

  const req = server.ingatReq();
  assert.equal(req.length, 2);
  assert.equal(req[0].metode, 'GET');
  assert.equal(req[1].metode, 'POST');
  assert.equal(req[1].body.mode, 'pasang');
  assert.equal(req[1].body.sub.endpoint, push.sub.endpoint);
  assert.ok(req[1].body.zona);
  assert.equal(tab.ls.getItem('bukuUang.ingat.budi'), 'true');
  assert.equal(tab.$('ingatB').textContent, 'Matikan pengingat');
  assert.equal(tab.$('ingatUji').hidden, false);

  // Kirim contoh 200
  await tab.$('ingatUji').picu('click');
  await tenang();
  assert.equal(server.ingatReq().at(-1).body.mode, 'contoh');
  assert.equal(tab.$('toastT').textContent, 'Contoh pengingat dikirim');

  // Kirim contoh 429
  server.hasilContoh = 429;
  await tab.$('ingatUji').picu('click');
  await tenang();
  assert.match(tab.$('toastT').textContent, /tunggu|sering/i);

  // Kirim contoh 404
  server.hasilContoh = 0;
  delete server.ingat.budi[push.sub.endpoint];
  await tab.$('ingatUji').picu('click');
  await tenang();
  assert.match(tab.$('toastT').textContent, /nyalakan ulang|aktifkan lagi/i);

  // Matikan pengingat
  const ep = push.sub.endpoint;
  await tab.$('ingatB').picu('click');
  await tenang();
  assert.deepEqual(server.ingatReq().at(-1).body, { mode: 'lepas', endpoint: ep });
  assert.equal(push.sub, null);
  assert.equal(tab.ls.getItem('bukuUang.ingat.budi'), null);
  assert.equal(tab.$('ingatB').textContent, 'Aktifkan pengingat');
  assert.equal(tab.$('ingatUji').hidden, true);
});

test('?buka=hut dan pesan service worker membuka tab Hutangku serta tetap tertutup PIN bila aktif', async () => {
  const server = new Server();
  const push = buatPush({ izin: 'granted' });
  const tab = buka(server, { search: '?buka=hut', nav: push.nav, tambahan: push.tambahan });
  await tenang();

  assert.equal(tab.loc.search, '');
  assert.ok(tab.riwayat.includes('/'));
  assert.equal(tab.$('v-hut').hidden, false);
  assert.equal(tab.$('v-home').hidden, true);
  assert.equal(tab.$('addHut').textContent, '+ Tambah hutang');

  // Pindah ke tab lain dan arah pinjaman orang, lalu kirim pesan SW.
  await tab.klik({ h: 'mereka' });
  assert.equal(tab.$('addHut').textContent, '+ Tambah pinjaman');
  await tab.klik({ go: 'home' });
  assert.equal(tab.$('v-home').hidden, false);
  await push.kirimPesan({ buka: 'hut' });
  assert.equal(tab.$('v-hut').hidden, false);
  assert.equal(tab.$('v-home').hidden, true);
  assert.equal(tab.$('addHut').textContent, '+ Tambah hutang');

  // Bila PIN aktif, layar PIN tetap menutup saat dibuka lewat ?buka=hut.
  const lsPin = new Penyimpanan();
  lsPin.setItem('bukuUang.kunci.budi', JSON.stringify({ garam: '00'.repeat(16), putaran: 1, hash: 'aa'.repeat(32), salah: 0, sampai: 1e12 }));
  const tabPin = buka(server, { ls: lsPin, search: '?buka=hut', nav: push.nav, tambahan: push.tambahan });
  await tenang();
  assert.equal(tabPin.$('pinL').hidden, false);
  assert.equal(tabPin.$('v-hut').hidden, false);
});

test('izin ditolak menampilkan panduan tanpa memanggil server', async () => {
  const server = new Server();
  const push = buatPush({ izin: 'default', hasilIzin: 'denied' });
  const tab = buka(server, { nav: push.nav, tambahan: push.tambahan });
  await tenang();

  await tab.$('ingatB').picu('click');
  await tenang();

  assert.equal(server.ingatReq().length, 0);
  assert.match(tab.$('iStatus').textContent, /diblokir|setelan/i);
  assert.equal(tab.$('ingatB').disabled, true);
  assert.equal(tab.$('ingatUji').hidden, true);
  assert.match(tab.$('toastT').textContent, /diblokir|setelan/i);
});

test('browser tanpa push API menyembunyikan kartu; iPhone/iPad non-standalone menampilkan panduan tanpa tombol', async () => {
  const server = new Server();

  // Browser biasa tanpa serviceWorker/PushManager/Notification: kartu disembunyikan tanpa error.
  const tabBiasa = buka(server);
  await tenang();
  assert.equal(tabBiasa.$('iKartu').hidden, true);
  await tabBiasa.$('logout').picu('click');
  await tenang();

  // iPhone belum dipasang ke Layar Utama: tampilkan petunjuk tanpa tombol.
  const tabIos = buka(new Server(), {
    nav: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1', standalone: false }
  });
  await tenang();
  assert.equal(tabIos.$('iKartu').hidden, false);
  assert.match(tabIos.$('iStatus').textContent, /Layar Utama/);
  assert.match(tabIos.$('iStatus').textContent, /Safari/);
  assert.equal(tabIos.$('ingatB').hidden, true);
  assert.equal(tabIos.$('ingatUji').hidden, true);

  // iPad dengan UA desktop (MacIntel + maxTouchPoints > 1) non-standalone.
  const tabIpad = buka(new Server(), { nav: { userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 } });
  await tenang();
  assert.equal(tabIpad.$('iKartu').hidden, false);
  assert.equal(tabIpad.$('ingatB').hidden, true);
  assert.equal(tabIpad.$('ingatUji').hidden, true);
});

test('kunci VAPID berubah membuat langganan baru dan ganti password mengirim ulang pasang dengan token baru', async () => {
  const server = new Server();
  const kunciLama = new Uint8Array(65).fill(1);
  const kunciBaru = new Uint8Array(65).fill(2);
  server.kunciIngat = Buffer.from(kunciBaru).toString('base64url');

  const ls = new Penyimpanan();
  ls.setItem('bukuUang.ingat.budi', 'true');
  const subLama = buatSub('https://fcm.googleapis.com/fcm/send/lama', kunciLama);
  const push = buatPush({ izin: 'granted', subAwal: subLama });

  const tab = buka(server, { ls, nav: push.nav, tambahan: push.tambahan });
  await tenang();

  assert.deepEqual(push.log.map(x => x.aksi), ['unsubscribe', 'subscribe']);
  assert.deepEqual([...push.log[1].opts.applicationServerKey], [...kunciBaru]);
  assert.equal(server.ingatReq().at(-1).body.mode, 'pasang');
  assert.equal(server.ingatReq().at(-1).body.sub.endpoint, push.sub.endpoint);

  // Ganti password: kirim pasang ulang dengan token baru tanpa unsubscribe/subscribe ulang.
  server.permintaan.length = 0;
  push.log.length = 0;
  await tab.$('gantiPw').picu('click');
  await tab.isiDialog({ pw: 'rahasia123', baru: 'baruku1234', ulang: 'baruku1234' });
  await tenang();

  assert.deepEqual(push.log, []);
  const req = server.ingatReq();
  assert.equal(req.at(-1).body.mode, 'pasang');
  assert.equal(req.at(-1).auth, 't-budi-v1');
});

test('signOut melepas langganan lokal tanpa panggil server, penanda tetap ada, dan tab lama tidak melepas sesi akun lain', async () => {
  const server = new Server();
  const ls = new Penyimpanan();
  ls.setItem('bukuUang.ingat.budi', 'true');
  const push = buatPush({ izin: 'granted' });
  const tab = buka(server, { ls, nav: push.nav, tambahan: push.tambahan });
  await tenang();
  assert.ok(push.sub);

  // Keluar: unsubscribe lokal, tidak memanggil /api/ingat, penanda tetap ada.
  server.permintaan.length = 0;
  push.log.length = 0;
  await tab.$('logout').picu('click');
  await tenang();

  assert.equal(push.sub, null);
  assert.deepEqual(push.log.map(x => x.aksi), ['unsubscribe']);
  assert.equal(server.ingatReq().length, 0);
  assert.equal(ls.getItem('bukuUang.ingat.budi'), 'true');
  assert.equal(tab.$('iKartu').hidden, true);

  // Masuk kembali: otomatis subscribe dan kirim pasang ulang.
  tab.$('lUser').value = 'budi';
  tab.$('lPass').value = 'rahasia123';
  await tab.$('lockF').picu('submit');
  await tenang();

  assert.ok(push.sub);
  assert.equal(server.ingatReq().at(-1).body.mode, 'pasang');
  assert.equal(tab.$('ingatB').textContent, 'Matikan pengingat');

  // Tab lain sudah mengganti akun tersimpan ke ani; tab budi yang kena 401 tidak boleh melepas langganan.
  const epAktif = push.sub.endpoint;
  push.log.length = 0;
  ls.setItem('bukuUang.me', JSON.stringify({ username: 'ani', name: 'ani' }));
  ls.setItem('bukuUang.token', 't-ani');
  server.token.delete('t-budi');
  await tab.dok.picu('visibilitychange');
  await tenang();

  assert.equal(tab.$('lock').hidden, false);
  assert.equal(push.sub?.endpoint, epAktif);
  assert.deepEqual(push.log, []);
});

test('dua akun di satu HP: akun B melihat nonaktif dan melepas langganan lama saat menyalakan', async () => {
  const server = new Server();
  server.data.ani = isi({});
  server.token.set('t-ani', 'ani');

  const ls = new Penyimpanan();
  ls.setItem('bukuUang.ingat.budi', 'true');
  ls.setItem('bukuUang.token', 't-ani');
  ls.setItem('bukuUang.me', JSON.stringify({ username: 'ani', name: 'ani' }));
  ls.setItem('bukuUang.baru', String(Date.now()));

  const subBudi = buatSub('https://fcm.googleapis.com/fcm/send/budi', new Uint8Array(65).fill(9));
  const push = buatPush({ izin: 'granted', subAwal: subBudi });

  const tab = buka(server, { ls, masuk: 'ani', nav: push.nav, tambahan: push.tambahan });
  await tenang();

  assert.equal(tab.$('ingatB').textContent, 'Aktifkan pengingat');
  assert.equal(tab.$('ingatUji').hidden, true);
  assert.equal(server.ingatReq().length, 0);

  await tab.$('ingatB').picu('click');
  await tenang();

  assert.deepEqual(push.log.map(x => x.aksi), ['unsubscribe', 'subscribe']);
  assert.equal(push.log[0].endpoint, 'https://fcm.googleapis.com/fcm/send/budi');
  assert.equal(server.ingatReq().at(-1).auth, 't-ani');
  assert.equal(server.ingatReq().at(-1).body.mode, 'pasang');
  assert.equal(ls.getItem('bukuUang.ingat.ani'), 'true');
  assert.equal(ls.getItem('bukuUang.ingat.budi'), 'true');
});

test('hapus akun menghapus penanda lokal bukuUang.ingat.<u> dan index.html lama tanpa kartu tidak error', async () => {
  const server = new Server();
  const ls = new Penyimpanan();
  ls.setItem('bukuUang.ingat.budi', 'true');
  const push = buatPush({ izin: 'granted' });

  const tab = buka(server, {
    ls, tanpa: ['iKartu', 'iStatus', 'ingatB', 'ingatUji'],
    nav: push.nav, tambahan: push.tambahan
  });
  await tenang();

  assert.ok(tab.$('iKartu'));
  assert.ok(tab.$('ingatB'));
  assert.equal(ls.getItem('bukuUang.ingat.budi'), 'true');

  await tab.$('hapusAkun').picu('click');
  await tenang();
  await tab.isiDialog({ pw: 'rahasia123' });
  await tenang();

  assert.equal(ls.getItem('bukuUang.ingat.budi'), null);
});

test('operasi langganan berjalan berurutan saat keluar terjadi di tengah sinkronisasi', async () => {
  const server = new Server();
  let lepasGet;
  server.tahan = p => {
    if (p.url === '/api/ingat' && p.metode === 'GET') return new Promise(r => { lepasGet = r; });
  };
  const ls = new Penyimpanan();
  ls.setItem('bukuUang.ingat.budi', 'true');
  const subAwal = buatSub('https://fcm.googleapis.com/fcm/send/awal', null);
  const push = buatPush({ izin: 'granted', subAwal });

  const tab = buka(server, { ls, nav: push.nav, tambahan: push.tambahan });
  await tenang();
  assert.ok(lepasGet, 'GET /api/ingat sedang ditahan');

  // Keluar saat GET /api/ingat masih tertahan: unsubscribe menunggu antrean selesai.
  await tab.$('logout').picu('click');
  assert.ok(push.sub);
  lepasGet();
  await tenang();

  assert.equal(push.sub, null);
  assert.deepEqual(push.log.map(x => x.aksi), ['unsubscribe']);
  assert.equal(server.ingatReq().filter(p => p.metode === 'POST').length, 0);
});
test('tab lama tidak menyalakan lagi pengingat yang dimatikan, dan tidak mendaftar untuk akun yang sudah keluar', async () => {
  const server = new Server(), ls = new Penyimpanan(); ls.setItem('bukuUang.ingat.budi', 'true');
  const push = buatPush({ izin: 'granted' }), o = { ls, nav: push.nav, tambahan: push.tambahan }, t1 = buka(server, o); await tenang(); const t2 = buka(server, o); await tenang();
  await Promise.all([t1.$('ingatB').picu('click'), t2.jendela.picu('online')]); await tenang();
  assert.equal(push.sub, null); assert.equal(ls.getItem('bukuUang.ingat.budi'), null);
  ls.setItem('bukuUang.ingat.budi', 'true'); ls.setItem('bukuUang.me', JSON.stringify({ username: 'ani', name: 'ani' })); server.permintaan.length = 0;
  await t2.$('ingatB').picu('click'); await tenang(); assert.equal(server.ingatReq().filter(p => p.body?.mode === 'pasang').length, 0);
});
test('keluar dari akun lama tidak mencabut pengingat akun lain yang sudah masuk', async () => {
  const server = new Server(), ls = new Penyimpanan(); ls.setItem('bukuUang.ingat.budi', 'true'); const push = buatPush({ izin: 'granted' }), tab = buka(server, { ls, nav: push.nav, tambahan: push.tambahan }); await tenang();
  let lepas; server.locks.request('bukuUang.ingat', () => new Promise(r => { lepas = r; })); await tenang(); await tab.$('logout').picu('click'); await tenang();
  ls.setItem('bukuUang.me', JSON.stringify({ username: 'ani', name: 'ani' })); ls.setItem('bukuUang.ingat.ani', 'true'); lepas(); await tenang(); assert.ok(push.sub);
});
test('sinkronisasi yang gagal terlihat di kartu dan dicoba lagi saat internet kembali', async () => {
  const server = new Server(), ls = new Penyimpanan(); ls.setItem('bukuUang.ingat.budi', 'true'); server.online = false; const push = buatPush({ izin: 'granted' }), tab = buka(server, { ls, nav: push.nav, tambahan: push.tambahan }); await tenang();
  assert.match(tab.$('iStatus').textContent, /Belum tersambung/); server.online = true; await tab.jendela.picu('online'); await tenang(); assert.match(tab.$('iStatus').textContent, /^Aktif/); assert.ok(push.sub);
});
