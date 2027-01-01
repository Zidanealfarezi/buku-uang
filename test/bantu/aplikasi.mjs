// Menjalankan app.js di Node dengan DOM tiruan seperlunya, localStorage bersama antartab, dan server palsu.
import { readFileSync } from 'node:fs';
import { setTimeout as tunggu } from 'node:timers/promises';
import vm from 'node:vm';

const KODE = new vm.Script(readFileSync(process.env.APP_JS || new URL('../../app.js', import.meta.url), 'utf8'), { filename: 'app.js' });
export const COLS = ['akun', 'tx', 'hutang', 'rutin', 'atur', 'paket'];
const salin = x => JSON.parse(JSON.stringify(x));

export class Penyimpanan {
  #m = new Map(); penuh = false; tab = new Set();
  get length() { return this.#m.size; }
  key(i) { return [...this.#m.keys()][i] ?? null; }
  getItem(k) { return this.#m.get(k) ?? null; }
  setItem(k, v) { if (this.penuh) throw new Error('QuotaExceededError'); this.#m.set(k, String(v)); this.ubah?.(k, String(v)); }
  removeItem(k) { if (this.#m.delete(k)) this.ubah?.(k, null); }
  kunci(p) { return [...this.#m.keys()].filter(k => k.startsWith(p)); }
}

export class Server {
  constructor(data = {}) { this.data = { budi: isi(data) }; }
  online = true; permintaan = []; token = new Map([['t-budi', 'budi']]); batas = Infinity; hapus = [];
  google = { enabled: false };
  cadangan = {}; hasilPulih = 0;
  sandiHapus = 'rahasia123'; sandi = {}; pulih = {}; versi = {}; hasilHapus = []; terputus = new Set();
  kunciIngat = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
  ingat = {}; hasilContoh = 0; hasilPasang = 0;
  #nKode = 0; #nRef = 0;
  tahan = null; // fungsi async opsional: menahan jawaban
  async fetch(url, o = {}) {
    const metode = o.method || 'GET', isiBody = o.body ? JSON.parse(o.body) : null, auth = o.headers?.authorization?.slice(7);
    const p = { url, metode, body: isiBody, auth }; this.permintaan.push(p);
    if (!this.online) throw new TypeError('offline');
    const j = (status, b) => ({ ok: status < 400, status, json: async () => b, blob: async () => b });
    const jawab = this.#jawab(p, j); if (this.tahan) await this.tahan(p); return jawab;
  }
  #jawab({ url, metode, body, auth }, j) {
    if (url === '/api/google') {
      const g = this.google, st = u => g.akun?.[u] ?? g;
      if (metode === 'GET') {
        if (!auth) return j(200, { enabled: !!g.enabled });
        const u = this.token.get(auth); if (!u || this.terputus.has(u)) return j(401, {});
        const a = st(u); return j(200, { enabled: !!g.enabled, terhubung: !!a.terhubung, sandi: a.sandi ?? true, pulih: this.pulih[u]?.at ?? a.pulih ?? 0 });
      }
      if (!g.enabled) return j(404, { error: 'Login Google belum diaktifkan' });
      if (body?.mode === 'mulai' && body.aksi === 'hapus') {
        const u = this.token.get(auth); if (!u) return j(401, {});
        if (st(u).sandi !== false || !st(u).terhubung) return j(409, { error: 'Gunakan password untuk menghapus akun ini' });
      }
      if (body?.mode === 'mulai') { if (auth && !this.token.get(auth)) return j(401, {}); return j(200, { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=tes' }); }
      if (body?.mode === 'hapus') {
        const u = this.token.get(auth); if (!u) return j(401, {});
        if (!g.tiketHapus) return j(403, { error: 'Konfirmasi Google sudah habis. Ulangi dari menu Dompet' });
        return this.#hapusAkun(u, j);
      }
      if (body?.mode === 'putus') {
        const u = this.token.get(auth); if (!u) return j(401, {});
        const a = st(u); if (!(a.sandi ?? true)) return j(409, { error: 'Akun ini tidak punya password, jadi Google tidak bisa diputus' });
        a.terhubung = false; return j(200, { ok: true });
      }
      if (!g.tiket) return j(401, { error: 'Waktu login Google habis. Coba lagi' });
      if (body?.mode === 'selesai') {
        if (this.terputus.has(g.tiket.username)) return this.#hapusAkun(g.tiket.username, j, 410);
        if (g.tiket.username) { const u = g.tiket.username, t = 't-' + u; this.token.set(t, u); this.data[u] ??= isi({}); return j(200, { token: t, username: u, name: g.tiket.name || u }); }
        return j(200, { baru: true, name: g.tiket.name || '' });
      }
      if (body?.mode === 'daftar') {
        const u = String(body.username || '').trim().toLowerCase(), t = 't-' + u;
        if (this.data[u]) return j(409, { error: 'Username sudah dipakai' });
        this.token.set(t, u); this.data[u] = isi({}); (g.akun ??= {})[u] = { terhubung: true, sandi: false };
        return j(200, { token: t, username: u, name: g.tiket.name || u });
      }
      return j(400, { error: 'mode' });
    }
    if (url === '/api/auth' && body?.mode === 'delete') {
      const u = this.token.get(auth); if (!u) return j(401, {});
      if ((this.google.akun?.[u] ?? this.google).sandi === false) return j(409, { error: 'Akun ini masuk lewat Google' });
      if (body.password !== (this.sandi[u] ?? this.sandiHapus)) return j(403, { error: 'Password salah' });
      return this.#hapusAkun(u, j);
    }
    if (url === '/api/auth' && body?.mode === 'ganti') {
      const u = this.token.get(auth); if (!u || this.terputus.has(u)) return j(401, {});
      if ((this.google.akun?.[u] ?? this.google).sandi === false) return j(409, { error: 'Akun ini masuk lewat Google' });
      const baru = String(body.baru || '');
      if (baru.length < 8 || baru.length > 128) return j(400, { error: 'Password minimal 8 karakter' });
      if (body.password !== (this.sandi[u] ?? this.sandiHapus)) return j(403, { error: 'Password salah' });
      this.sandi[u] = baru;
      const t = this.#naikVersi(u);
      return j(200, { token: t, username: u, name: u });
    }
    if (url === '/api/auth' && body?.mode === 'kode') {
      const u = this.token.get(auth); if (!u || this.terputus.has(u)) return j(401, {});
      if ((this.google.akun?.[u] ?? this.google).sandi === false) return j(409, { error: 'Akun ini masuk lewat Google' });
      if (body.password !== (this.sandi[u] ?? this.sandiHapus)) return j(403, { error: 'Password salah' });
      const kode = this.#buatKode();
      this.pulih[u] = { kode, at: Date.now() };
      return j(200, { kode });
    }
    if (url === '/api/auth' && body?.mode === 'pulih') {
      const u = String(body.username || '').trim().toLowerCase(), baru = String(body.baru || '');
      if (!/^[a-z0-9_.]{3,24}$/.test(u)) return j(400, { error: 'Username 3–24 karakter: huruf kecil, angka, titik, atau garis bawah' });
      if (baru.length < 8 || baru.length > 128) return j(400, { error: 'Password minimal 8 karakter' });
      const p = this.pulih[u], kn = this.#normKode(body.kode);
      if (!p || !kn || kn !== this.#normKode(p.kode) || (this.google.akun?.[u] ?? this.google).sandi === false) return j(401, { error: 'Username atau kode pemulihan salah' });
      if (this.terputus.has(u)) return this.#hapusAkun(u, j, 410);
      this.sandi[u] = baru;
      const t = this.#naikVersi(u), kode = this.#buatKode();
      this.pulih[u] = { kode, at: Date.now() }; this.data[u] ??= isi({});
      return j(200, { token: t, username: u, name: u, kode });
    }
    if (url === '/api/auth' && body && body.mode !== 'logout') {
      const u = body.username;
      if (body.mode === 'login' && this.terputus.has(u)) {
        if (body.password !== (this.sandi[u] ?? this.sandiHapus)) return j(401, { error: 'Username atau password salah' });
        return this.#hapusAkun(u, j, 410);
      }
      if (body.mode === 'login' && this.sandi[u] !== undefined && body.password !== this.sandi[u]) {
        return j(401, { error: 'Username atau password salah' });
      }
      const v = this.versi[u] || 0, t = v ? `t-${u}-v${v}` : 't-' + u;
      this.token.set(t, u); this.data[u] ??= isi({});
      if (body.mode === 'signup') {
        this.sandi[u] = body.password;
        const kode = this.#buatKode(); this.pulih[u] = { kode, at: Date.now() };
        return j(200, { token: t, username: u, name: body.name || u, kode });
      }
      return j(200, { token: t, username: u, name: u });
    }
    const u = this.token.get(auth); if (!u) return j(401, {});
    if (this.terputus.has(u)) return j(401, {});
    if (url === '/api/auth') {
      if (metode === 'GET') {
        const t = `${auth}-r${++this.#nRef}`; this.token.set(t, u);
        return j(200, { username: u, name: u, token: t, sandi: (this.google.akun?.[u] ?? this.google).sandi ?? true });
      }
      if (body?.mode === 'logout') this.token.delete(auth);
      return j(200, { ok: true });
    }
    if (url.startsWith('/api/cadangan')) {
      const c = this.cadangan, id = body?.id ?? new URLSearchParams(url.split('?')[1]).get('id');
      if (!id) return j(200, { daftar: Object.entries(c).map(([id, x]) => ({ id, waktu: x.waktu })) });
      if (metode === 'GET') return j(200, { id, waktu: c[id].waktu, jumlah: Object.fromEntries(COLS.map(k => [k, Object.keys(c[id].data[k] || {}).length])), terakhir: '2026-12-30' });
      if (this.hasilPulih) return j(this.hasilPulih, { error: 'Cadangan ini sudah berganti. Pilih lagi' });
      this.data[u] = isi(c[id].data); return j(200, salin(this.data[u]));
    }
    if (url === '/api/ingat') {
      if (metode === 'GET') return j(200, { kunci: this.kunciIngat });
      if (body?.mode === 'pasang') {
        if (this.hasilPasang) return j(this.hasilPasang, { error: 'Gagal menyimpan pengingat' });
        const s = body.sub;
        if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return j(400, { error: 'Langganan tidak valid' });
        (this.ingat[u] ??= {})[s.endpoint] = { sub: salin(s), zona: body.zona || 'Asia/Jakarta', auth, v: this.versi[u] || 0 };
        return j(200, { ok: true });
      }
      if (body?.mode === 'lepas') {
        if (!body.endpoint) return j(400, { error: 'Endpoint wajib diisi' });
        delete this.ingat[u]?.[body.endpoint];
        return j(200, { ok: true });
      }
      if (body?.mode === 'contoh') {
        if (!body.endpoint) return j(400, { error: 'Endpoint wajib diisi' });
        if (this.hasilContoh === 429) return j(429, { error: 'Terlalu sering mengirim contoh. Tunggu sebentar' });
        if (this.hasilContoh) return j(this.hasilContoh, { error: 'Gagal mengirim contoh' });
        if (!this.ingat[u]?.[body.endpoint]) return j(404, { error: 'Langganan tidak ditemukan' });
        return j(200, { ok: true });
      }
      return j(400, { error: 'mode' });
    }
    if (url === '/api/scan') return j(200, { enabled: false });
    if (url.startsWith('/api/media')) { if (metode === 'DELETE') this.hapus.push(decodeURIComponent(url.split('id=')[1])); return j(200, { id: 'foto-baru' }); }
    if (metode === 'GET') return j(200, salin(this.data[u]));
    const d = salin(this.data[u]), ukur = x => JSON.stringify(x).length, awal = ukur(d);
    if (body.ops.length > 200) return j(400, {});
    for (const x of body.ops) if (x.obj === null) delete d[x.col][x.id]; else d[x.col][x.id] = x.obj;
    if (ukur(d) > Math.max(this.batas, awal)) return j(413, {});
    this.data[u] = d; return j(200, salin(d));
  }
  #buatKode() { return `AAAAA-BBBBB-CCCCC-D${String(++this.#nKode).padStart(4, '0')}`; }
  #normKode(k) {
    const s = String(k || '').toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    return /^[0-9A-HJKMNP-TV-Z]{20}$/.test(s) ? s : '';
  }
  #naikVersi(u) {
    for (const [t, akun] of this.token) if (akun === u) this.token.delete(t);
    const v = (this.versi[u] = (this.versi[u] || 0) + 1), t = `t-${u}-v${v}`;
    this.token.set(t, u); return t;
  }
  #hapusAkun(u, j, selesai = 200) {
    const status = this.hasilHapus.shift();
    if (status === 503) { this.terputus.add(u); return j(status, { error: 'Gagal menghapus akun sepenuhnya. Coba lagi sebentar' }); }
    if (status === 429) return j(status, { error: 'Terlalu banyak percobaan. Coba lagi nanti' });
    delete this.data[u]; delete this.sandi[u]; delete this.pulih[u]; delete this.versi[u]; delete this.ingat[u]; this.terputus.delete(u);
    for (const [t, akun] of this.token) if (akun === u) this.token.delete(t);
    return selesai === 410 ? j(410, { error: 'Akun ini sudah dihapus' }) : j(200, { ok: true });
  }
  kirim() { return this.permintaan.filter(p => p.url === '/api/data' && p.metode === 'POST'); }
  ingatReq() { return this.permintaan.filter(p => p.url === '/api/ingat'); }
}
export const isi = d => ({ ...Object.fromEntries(COLS.map(c => [c, {}])), ...salin(d) });

class Elemen {
  constructor(id = '') { this.id = id; this.dengar = {}; this.dataset = {}; this.style = {}; this.children = []; this.options = []; this.value = ''; this.innerHTML = ''; this.textContent = ''; this.files = []; this.hidden = false;
    const k = new Set(); this.classList = { add: x => k.add(x), remove: x => k.delete(x), contains: x => k.has(x), toggle: (x, y = !k.has(x)) => (y ? k.add(x) : k.delete(x), y) }; }
  addEventListener(n, f) { (this.dengar[n] ??= []).push(f); }
  picu(n, e = {}) { return Promise.all((this.dengar[n] || []).map(f => f({ target: this, preventDefault() {}, ...e }))); }
  querySelector() { return new Elemen(); } closest() { return null; }
  setAttribute() {} removeAttribute() {} focus() {} scrollIntoView() {} appendChild(e) { this.pasang?.(e); } remove() {}
}

export function buka(server, { ls = new Penyimpanan(), masuk = 'budi', jam, kunci = true, konfirmasi = () => true, search = '', tanpa = [], tambahan = {}, nav: navEkstra = {} } = {}) {
  if (masuk && !ls.getItem('bukuUang.token')) { ls.setItem('bukuUang.token', 't-' + masuk); ls.setItem('bukuUang.me', JSON.stringify({ username: masuk, name: masuk })); ls.setItem('bukuUang.baru', String(Date.now())); }
  const el = {}, $ = id => el[id] ??= new Elemen(id), dok = new Elemen(), jendela = new Elemen(), waktu = [];
  Object.assign(dok, { getElementById: id => tanpa.includes(id) && !el[id] ? null : $(id), querySelectorAll: () => [], createElement: () => new Elemen(), body: new Elemen(), head: new Elemen(), visibilityState: 'visible' });
  dok.body.pasang = e => { for (const x of [e, ...(e.isi || [])]) if (x.id) el[x.id] = x; };
  const D = jam ? class extends Date { constructor(...a) { a.length ? super(...a) : super(jam); } static now() { return +new Date(jam); } } : Date;
  let nilai = {};
  const Kosong = class { observe() {} unobserve() {} };
  const pindah = [], loc = { search, assign: u => pindah.push(u) };
  const riwayat = [], hist = { replaceState: (_s, _t, u) => { riwayat.push(u); loc.search = String(u).includes('?') ? '?' + String(u).split('?')[1] : ''; } };
  const salinan = [];
  const nav = { clipboard: { writeText: async t => { salinan.push(String(t)); } }, ...(kunci ? { locks: server.locks ??= locks() } : {}), ...navEkstra };
  const g = { document: dok, localStorage: ls, Date: D, console, AbortSignal, URLSearchParams, URL, crypto: globalThis.crypto,
    navigator: nav, location: loc, history: hist, scrollTo() {}, confirm: konfirmasi, IntersectionObserver: Kosong, MutationObserver: Kosong,
    FormData: class { *[Symbol.iterator]() { yield* Object.entries(nilai); } },
    setTimeout: (f, ms) => { const t = { f, ms }; waktu.push(t); return t; }, clearTimeout: t => { const i = waktu.indexOf(t); if (i >= 0) waktu.splice(i, 1); },
    addEventListener: (...a) => jendela.addEventListener(...a), fetch: (...a) => server.fetch(...a), ...tambahan };
  const tab = { $, dok, ls, jendela, waktu, pindah, riwayat, loc, salinan,
    klik: dataset => { const b = new Elemen(); b.dataset = dataset; return dok.picu('click', { target: { closest: () => b } }); },
    isiDialog: v => { nilai = v; return $('dF').picu('submit'); },
    batalDialog: () => $('dF').picu('click', { target: $('hapusBatal') }),
    hapusDialog: () => $('dF').picu('click', { target: { closest: s => s === '[data-dhapus]' } }),
    catat(jml, ket = '') { $('addB').picu('click'); $('amt').picu('input', { target: { value: String(jml) } }); $('note').value = ket; return $('form').picu('submit'); },
    jalankan: async ms => { for (const t of [...waktu]) if (t.ms <= ms) { waktu.splice(waktu.indexOf(t), 1); await t.f(); } await tenang(); } };
  ls.tab.add(tab);
  ls.ubah = (key, newValue) => { for (const t of ls.tab) if (t !== ls.aktif) queueMicrotask(() => t.jendela.picu('storage', { key, newValue })); };
  KODE.runInNewContext(g);
  return tab;
}
function locks() { const ekor = new Map(); return { request: (n, f) => { const p = (ekor.get(n) || Promise.resolve()).then(f); ekor.set(n, p.catch(() => {})); return p; } }; }
export const tenang = () => tunggu(25);
