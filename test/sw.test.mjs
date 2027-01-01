import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const KODE = new vm.Script(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { filename: 'sw.js' });
const ASAL = 'https://cashlog.example';
const HALAMAN = '/hapus-akun.html';
const html = readFileSync(new URL('..' + HALAMAN, import.meta.url), 'utf8');

function pasang() {
  const dengar = new Map(), tersimpan = new Map(), daftar = new Map([['cashlog-2027-17', new Map()]]);
  const isi = new Map([['/', 'Cashlog utama'], [HALAMAN, html]]);
  const waktu = new Set();
  const sw = {
    online: true, klaim: false, daftar, tersimpan, isi, waktu,
    jaringan: async r => { if (!sw.online) throw new TypeError('offline'); return new Response(isi.get(new URL(r.url).pathname)); },
    picu(n, e = {}) {
      let hasil; const janji = [];
      dengar.get(n)({ ...e, waitUntil: p => janji.push(p), respondWith: p => { hasil = p; } });
      return { hasil, selesai: Promise.all(janji) };
    },
    buka(path, method = 'GET') { return sw.picu('fetch', { request: { url: ASAL + path, method, mode: 'navigate' } }); }
  };
  const cache = {
    addAll: async paths => { for (const k of paths) tersimpan.set(k, new Response(isi.get(k))); },
    match: async k => tersimpan.get(k)?.clone(),
    put: async (k, r) => { tersimpan.set(k, r); }
  };
  KODE.runInNewContext({
    URL, location: { origin: ASAL }, addEventListener: (n, f) => dengar.set(n, f),
    skipWaiting() {}, clients: { claim: () => { sw.klaim = true; } },
    caches: { open: async n => { daftar.set(n, tersimpan); return cache; }, keys: async () => [...daftar.keys()], delete: async n => daftar.delete(n) },
    fetch: (...a) => sw.jaringan(...a),
    setTimeout: f => { waktu.add(f); return f; }, clearTimeout: f => waktu.delete(f)
  });
  return sw;
}

test('service worker memasang cache baru dan memisahkan halaman publik dari aplikasi', async () => {
  const sw = pasang(); await sw.picu('install').selesai; await sw.picu('activate').selesai;
  assert.equal(sw.daftar.size, 1); assert.match([...sw.daftar.keys()][0], /^cashlog-2027-\d+$/);
  assert.equal(sw.klaim, true);
  assert.equal(await sw.tersimpan.get(HALAMAN).clone().text(), html);
  sw.isi.set(HALAMAN, 'Panduan terbaru');
  const online = sw.buka(HALAMAN);
  assert.equal(await (await online.hasil).text(), 'Panduan terbaru');
  await online.selesai;
  assert.equal(await sw.tersimpan.get('/').clone().text(), 'Cashlog utama');
  sw.online = false;
  for (const path of ['/', '/?catat=1', '/index.html', '/?google=hapus']) {
    assert.equal(await (await sw.buka(path).hasil).text(), 'Cashlog utama', path);
  }
  assert.equal(await (await sw.buka(HALAMAN).hasil).text(), 'Panduan terbaru');
});

test('navigasi lambat memakai cache halaman sendiri dan tetap memperbaruinya', async () => {
  const sw = pasang(); await sw.picu('install').selesai;
  let jawab; sw.jaringan = () => new Promise(r => { jawab = r; });
  const lambat = sw.buka(HALAMAN);
  await new Promise(r => setImmediate(r));
  assert.equal(sw.waktu.size, 1);
  for (const f of sw.waktu) f();
  assert.equal(await (await lambat.hasil).text(), html);
  jawab(new Response('Panduan setelah jaringan pulih')); await lambat.selesai;
  assert.equal(await sw.tersimpan.get(HALAMAN).clone().text(), 'Panduan setelah jaringan pulih');
  assert.equal(await sw.tersimpan.get('/').clone().text(), 'Cashlog utama');
});

test('path lain tidak memakai cache root dan API maupun asset links dilewati', async () => {
  const sw = pasang(); await sw.picu('install').selesai;
  for (const path of ['/hapus-akun', '/privasi.html']) {
    sw.isi.set(path, 'jaringan ' + path);
    assert.equal(await (await sw.buka(path).hasil).text(), 'jaringan ' + path);
    assert.equal(sw.tersimpan.has(path), false);
    sw.online = false; await assert.rejects(sw.buka(path).hasil, /offline/); sw.online = true;
  }
  for (const path of ['/api/data', '/api/google?code=x&state=y', '/.well-known/assetlinks.json']) {
    assert.equal(sw.buka(path).hasil, undefined, path);
  }
  assert.equal(sw.buka('/', 'POST').hasil, undefined);
  sw.jaringan = async () => ({ ok: true, redirected: true });
  const dialihkan = sw.buka('/'); await dialihkan.hasil; await dialihkan.selesai;
  assert.equal(await sw.tersimpan.get('/').clone().text(), 'Cashlog utama');
});

test('halaman publik menjelaskan penghapusan akun Cashlog tanpa login atau skrip', () => {
  assert.match(html, /<!doctype html>\s*<html lang="id">/i);
  assert.match(html, /<title>Hapus akun Cashlog<\/title>/);
  assert.match(html, /<ol>[\s\S]*Dompet[\s\S]*password[\s\S]*Google[\s\S]*<\/ol>/);
  for (const kata of ['transaksi', 'cadangan', 'foto', 'Tautan akun Google', 'sesi login', '15–60 menit', 'offline']) assert.ok(html.includes(kata), kata);
  assert.match(html, /href="\/">Buka Cashlog<\/a>/);
  assert.doesNotMatch(html, /noindex|<script|mailto:|placeholder/i);
});
