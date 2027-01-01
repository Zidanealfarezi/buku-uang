# Rencana login Google

## Keputusan akhir (Claude) — berlaku bila berbeda dengan rencana di bawah
- **Alur:** authorization code + PKCE, pindah halaman. Server menukar kode langsung ke Google, jadi tidak perlu JWKS, skrip luar, atau token di URL. Butuh `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`.
- **Redirect URI:** `https://<domain>/api/google`.
- **Status alur:** cookie `__Host-` bertanda tangan (HttpOnly, SameSite=Lax, 10 menit), bukan file Blob.
- **Data:** `bukuuang/google/<hash sub>.json` = `{ u }`, dan `google: <hash sub>` di file akun. Hubungan sah hanya kalau keduanya cocok, jadi reset akun otomatis memutusnya.
- **Endpoint:** `api/google.js`; kontraknya ada di komentar atas file itu.
- **Pembagian:** server dan tes server oleh Claude; `index.html`, `app.js`, `sw.js`, dan `test/app.test.mjs` oleh Antigravity; review oleh Codex.

---

# Rencana dari Antigravity

Berikut rencana implementasi penambahan **Login Google** di Cashlog tanpa dependensi npm baru (menggunakan `node:crypto` dan `fetch` bawaan Node 22). Tidak ada file yang diubah.

### Keputusan Arsitektur Utama
- **Alur OIDC pindah halaman (`response_type=id_token`, `response_mode=fragment`, `scope=openid profile`)**: hanya butuh satu env var `GOOGLE_CLIENT_ID` (tanpa `GOOGLE_CLIENT_SECRET` dan tanpa skrip eksternal GIS), memakai `location.assign(...)` ke `https://accounts.google.com/o/oauth2/v2/auth` lalu kembali ke `origin + '/'` dengan `#id_token=...&state=...`. Cara ini menghindari popup (`window.open` / `window.opener`) yang rusak di iPhone Home Screen (`display: standalone`), dan langsung membersihkan `location.hash` lewat `history.replaceState` begitu halaman termuat.
- **Semua rute auth tetap di [api/auth.js](api/auth.js)** agar tidak menambah jumlah Vercel Serverless Function, dengan modul bantu baru `api/_google.js` (prefiks `_` tidak di-deploy sebagai function).
- **Identitas & pemutusan otomatis saat reset**: pengguna dikenali lewat `sub` (di-hash `sha256('cashlog-google-sub:' + sub)`), bukan `email`, dengan tautan dua arah antara file akun dan indeks Google yang mengikat `saltHash` dari `user.salt`.

---

### Fitur 1: Konfigurasi & Penyembunyian Tombol (`GOOGLE_CLIENT_ID`)

- **File yang diubah**
  - [api/auth.js](api/auth.js): baca `process.env.GOOGLE_CLIENT_ID?.trim()`; layani permintaan konfigurasi publik dan tolak seluruh mode Google bila kosong.
  - [index.html](index.html): tambah tombol **"Masuk dengan Google"** di `#lockF` dan kartu **"Masuk dengan Google"** di `#v-akun` (menu Dompet), keduanya diberi atribut `hidden` secara default.
  - [app.js](app.js) (bagian `mulai` dan `renderAkun`): ambil konfigurasi saat mulai dengan `fetch()` mentah (bukan `api()`, supaya tidak memicu `signOut` saat offline/401); tampilkan tombol hanya jika `googleClientId` ada.
  - [README.md](README.md): dokumentasikan env var opsional `GOOGLE_CLIENT_ID` dan pengaturan *Authorized redirect URI* (`https://<domain>/`) di Google Cloud Console.
  - [sw.js](sw.js): naikkan versi cache (`C`) agar pengguna iPhone Home Screen mendapat `index.html` dan `app.js` terbaru.
- **Bentuk data di Blob**
  - Tidak ada perubahan data Blob pada fitur ini.
- **Endpoint**
  - `GET /api/auth?mode=google` (publik, `Cache-Control: no-store`) → `{ googleClientId: string | null }`.
  - `GET /api/auth` (dengan `Authorization: Bearer <token>`, tetap kompatibel mundur) → `{ username, name, token, googleLinked: boolean, hasPassword: boolean }`.
  - Jika `GOOGLE_CLIENT_ID` kosong, semua `POST /api/auth` bermode `google-*` mengembalikan `501 { error: 'Login Google belum diaktifkan' }`.
- **Risiko keamanan**
  - *Kebocoran rahasia*: hanya `GOOGLE_CLIENT_ID` (bersifat publik) yang dikirim ke klien; tidak ada secret di klien.
  - *Regresi sesi*: `GET /api/auth` tanpa `?mode=google` tetap mewajibkan `guard()` (`401` bila token tidak sah) agar perilaku lama tidak melemah.
- **Tes (`node:test` tanpa jaringan)**
  - Di [test/api.test.mjs](test/api.test.mjs): saat `GOOGLE_CLIENT_ID` kosong, `GET /api/auth?mode=google` mengembalikan `{ googleClientId: null }`, `POST /api/auth` mode `google-*` mengembalikan `501`, dan login/signup username+password tetap normal.
  - Di [test/app.test.mjs](test/app.test.mjs): saat `googleClientId` kosong atau server offline, tombol Google di `#lock` dan kartu Google di `#v-akun` tetap `hidden`.

---

### Fitur 2: Challenge `state`/`nonce` Pindah Halaman & Verifikasi ID Token (RS256 + JWKS)

- **File yang diubah**
  - `api/_google.js` *(baru)*:
    - Fetch & cache JWKS Google (`https://www.googleapis.com/oauth2/v3/certs`) mengikuti `Cache-Control: max-age` (dibatasi min/maks aman), dengan rotasi kunci otomatis bila `kid` tidak ditemukan di cache (dibatasi cooldown mis. 60 detik agar tidak jadi vektor DoS).
    - Verifikasi JWT ID token memakai `node:crypto` (`createPublicKey({ key: jwk, format: 'jwk' })` + `verify('RSA-SHA256', ...)`): cek struktur 3 bagian base64url, batas panjang token, `header.alg === 'RS256'`, `header.kid`, `aud === GOOGLE_CLIENT_ID`, `iss` dalam `['https://accounts.google.com', 'accounts.google.com']`, `exp > nowSec` (tanpa kelonggaran kedaluwarsa), `iat`/`nbf <= nowSec + 60`, `nonce` cocok (`timingSafeEqual`), dan `sub` string tidak kosong.
  - [api/_lib.js](api/_lib.js): tambah helper pembuatan & konsumsi atomik challenge OAuth (`createOAuthChallenge`, `consumeOAuthChallenge`) serta impor `del` dari `@vercel/blob`.
  - [api/auth.js](api/auth.js): tambah `mode: 'google-start'` dengan batas percobaan per IP (`30` per 15 menit).
  - [app.js](app.js) (bagian `mulai`): simpan `{ state, intent, exp }` sementara di `localStorage` (`bukuUang.gauth`, bertahan jika iOS menutup sementara halaman saat pengguna buka aplikasi 2FA), pindah halaman lewat `location.assign(...)`, lalu saat kembali ke `/` langsung baca `#id_token`/`#error`/`#state`, hapus `bukuUang.gauth`, dan bersihkan `location.hash` via `history.replaceState`.
- **Bentuk data di Blob**
  - Challenge sekali pakai (TTL 10 menit): `bukuuang/oauth/<hmac40(state)>.json`
    ```json
    {
      "nonce": "<32-hex>",
      "intent": "login | link",
      "u": "username (khusus intent link)",
      "account": "<accountId (khusus intent link)>",
      "exp": 1700000600000,
      "used": false
    }
    ```
  - Saat dikonsumsi: diperbarui secara atomik menjadi `{ "used": true, "exp": ... }` dengan `ifMatch: etag`, lalu dihapus dengan `del()` (best-effort) agar tidak menumpuk di Blob.
- **Endpoint**
  - `POST /api/auth` `{ mode: "google-start", intent: "login" | "link" }` (untuk `intent: "link"` wajib `Authorization: Bearer <token>`) → `{ state, nonce, clientId }`.
- **Risiko keamanan**
  - *Algorithm confusion (`alg: none` / `HS256`)*: tolak semua token selain `header.alg === 'RS256'` dan JWK `kty === 'RSA'`.
  - *Replay ID token / race condition paralel*: `nonce` dibuat server, disimpan di Blob, dan dikonsumsi atomik dengan `ifMatch: etag` sebelum dihapus, sehingga dua permintaan serentak dengan `state` yang sama pasti hanya meloloskan satu.
  - *Login CSRF & Link CSRF*: klien mencocokkan `state` di hash dengan `bukuUang.gauth` sebelum mengirim ke server; untuk `link`, server juga mengikat `u` dan `account` serta tetap mewajibkan `Authorization: Bearer <token>`.
  - *Kebocoran token di URL/riwayat*: token dikirim di `#fragment` (tidak pernah terkirim ke log server/Referer) dan langsung dihapus dari URL bar lewat `history.replaceState`.
  - *DoS lewat `kid` palsu atau spam `google-start`*: paksa-ulang JWKS diberi cooldown; `google-start` dibatasi per IP via `takeAttempt`.
- **Tes (`node:test` tanpa jaringan)**
  - Di [test/api.test.mjs](test/api.test.mjs): buat pasangan kunci RSA 2048-bit memakai `generateKeyPairSync('rsa', ...)`, ekspor JWK publik, dan mock `globalThis.fetch` untuk `https://www.googleapis.com/oauth2/v3/certs`. Uji:
    - Token RS256 valid lolos; JWKS di-cache (`fetch` hanya 1x).
    - Rotasi `kid` memicu 1 refresh JWKS dan lolos; `kid` palsu berulang menghormati cooldown.
    - Penolakan `401` untuk: tanda tangan rusak/kunci salah, `alg: 'none'`/`'HS256'`, `aud` salah, `iss` salah, `exp` lewat, `nbf`/`iat` masa depan, `nonce` salah/kosong, `sub` kosong.
    - Replay `state`/`nonce` secara berurutan maupun serentak (`Promise.all`) → hanya 1 yang berhasil, sisanya `401`.
    - Batas percobaan `google-start` (`429`).

---

### Fitur 3: Login Google Akun Terdaftar (Berbasis `sub`) & Putus Saat Reset Akun

- **File yang diubah**
  - [api/_lib.js](api/_lib.js):
    - Tambah helper `googleSubId(sub)` (`sha256('cashlog-google-sub:' + sub)`), `googleSaltHash(salt)` (`sha256('cashlog-google-link:' + salt)`), dan `findActiveGoogleUser(subId)`.
    - Perbarui `checkPassword()`: jika `typeof u.hash !== 'string'` (akun khusus Google tanpa password), tetap jalankan dummy `hash(password, 'x')` lalu kembalikan `null` agar tidak crash dan tetap tahan *timing attack*.
  - [api/auth.js](api/auth.js): tambah `mode: 'google-login'` dengan rate limit per IP (`20` per 15 menit, di-refund jika sukses seperti login biasa).
  - [app.js](app.js) (bagian `mulai`): kirim `POST /api/auth` `{ mode: 'google-login', idToken, state }`; jika `status === 'ok'`, simpan `TOKEN` dan `ME` lalu jalankan `masuk()`.
- **Bentuk data di Blob**
  - Field opsional baru di `bukuuang/users/<username>.json`:
    ```json
    {
      "name": "Zidane",
      "salt": "<32-hex>",
      "hash": "<64-hex> | null",
      "created": 1700000000000,
      "revoked": {},
      "google": {
        "sub": "<64-hex sha256(sub)>",
        "linkedAt": 1700000000000
      }
    }
    ```
  - Indeks pencarian `sub` baru di `bukuuang/google/<sha256(sub)>.json`:
    ```json
    {
      "u": "zidane",
      "saltHash": "<64-hex sha256(salt)>",
      "linkedAt": 1700000000000
    }
    ```
  - **Mekanisme putus saat reset**: `findActiveGoogleUser(subId)` hanya menganggap tautan aktif jika **ketiga** syarat terpenuhi: (1) file `bukuuang/users/<u>.json` ada, (2) `user.google?.sub === subId`, dan (3) `link.saltHash === googleSaltHash(user.salt)`. Jika admin menghapus `bukuuang/users/<u>.json` lalu username didaftarkan ulang (mendapat `salt` baru), syarat (2) dan (3) otomatis gagal sehingga hubungan Google lama langsung putus dan indeks lama dianggap usang (*stale*).
- **Endpoint**
  - `POST /api/auth` `{ mode: "google-login", idToken, state }` →
    - Jika tertaut aktif: `200 { status: "ok", token, username, name, googleLinked: true, hasPassword }`.
    - Jika belum tertaut / tautan usang: alirkan ke Fitur 4 (`200 { status: "choose-username", signupToken, suggestedName }`, atau `403` bila `ALLOW_SIGNUP === '0'`).
- **Risiko keamanan**
  - *Account takeover lewat email*: `email` di ID token tidak pernah dibaca atau dicocokkan; akun dengan email sama tetapi `sub` berbeda tidak dapat saling mengakses.
  - *Akses ulang setelah reset akun*: pengikatan dua arah (`user.google.sub` + `saltHash`) memastikan penghapusan `bukuuang/users/<username>.json` saja sudah cukup memutus semua sesi dan tautan Google lama tanpa perlu menghapus file di `bukuuang/google/`.
  - *Rotasi `SESSION_SECRET`*: karena nama file indeks dan `saltHash` memakai SHA-256 deterministik (bukan `SESSION_SECRET`), mengganti `SESSION_SECRET` hanya mencabut sesi aktif tanpa memutus tautan Google pengguna.
- **Tes (`node:test` tanpa jaringan)**
  - Di [test/api.test.mjs](test/api.test.mjs):
    - Login Google mengenali akun lewat `sub` walau klaim `email` berubah; `sub` berbeda dengan `email` sama tidak masuk ke akun lama.
    - Menghapus `bukuuang/users/<username>.json` memutus login Google; setelah username didaftarkan ulang (password atau Google lain), Google `sub` lama tetap ditolak masuk ke akun tersebut dan diperlakukan sebagai akun belum tertaut.
    - Login password ke akun Google-only (`hash: null`) mengembalikan `401` tanpa error; login password ke akun lama yang sudah terhubung Google tetap bekerja normal.

---

### Fitur 4: Akun Google Baru Memilih Username

- **File yang diubah**
  - [api/_lib.js](api/_lib.js):
    - Tambah `makeSignupToken(subId, suggestedName)` & `readSignupToken(token)` (HMAC dengan pemisah domain `'cashlog-google-signup:'`, TTL 10 menit, tidak bisa dipakai sebagai token sesi di `guard()`).
    - Tambah `createGoogleUser(username, name, subId)`: tulis `bukuuang/users/<username>.json` (`overwrite: false`, `hash: null`, `salt` acak, `google: { sub: subId, linkedAt }`), lalu tulis `bukuuang/google/<subId>.json` (`overwrite: false`, atau `ifMatch` bila menimpa indeks usang). Jika penulisan indeks gagal (race condition `sub` sudah dipakai), rollback hapus `users/<username>.json` dan kembalikan konflik. Jalankan migrasi `bukuuang/meta.json` & `INITIAL_DATA` **hanya setelah** kedua file sukses.
  - [api/auth.js](api/auth.js): tangani `mode: 'google-signup'` (cek `ALLOW_SIGNUP !== '0'`, validasi `USERNAME`, rate limit `['daftar:' + ip, 10, 60 * MENIT]`, validasi `signupToken`).
  - [index.html](index.html): tambah tampilan form pilih username di dalam `#lock` (`#googleBox`, `hidden` default) berisi input `Nama` (terisi otomatis dari profil Google), input `Username`, tombol **"Buat akun"**, dan tombol **"Batal"**.
  - [app.js](app.js) (bagian `mulai`): simpan `signupToken` hanya di memori JS (bukan `localStorage`), tampilkan form pilih username saat `status === 'choose-username'`, kirim `mode: 'google-signup'`, dan bila `409 Username sudah dipakai` izinkan pengguna memilih username lain tanpa login Google ulang.
- **Bentuk data di Blob**
  - Sama dengan Fitur 3 (`bukuuang/users/<username>.json` dengan `hash: null` + `bukuuang/google/<sha256(sub)>.json`), serta `bukuuang/meta.json` + `bukuuang/data/<username>.json` bila ini akun pertama.
- **Endpoint**
  - `POST /api/auth` `{ mode: "google-signup", signupToken, username, name }` → `200 { token, username, name, googleLinked: true, hasPassword: false }`, `409` jika username dipakai atau Google `sub` sudah tertaut, `403` jika `ALLOW_SIGNUP === '0'`, `401` jika `signupToken` tidak sah/kedaluwarsa.
- **Risiko keamanan**
  - *Pemalsuan/penyalahgunaan token lintas fungsi*: `signupToken` memakai domain HMAC terpisah dan format payload berbeda sehingga tidak pernah lolos `guard()`.
  - *Pendaftaran ganda paralel dengan `signupToken` yang sama*: penulisan `bukuuang/google/<subId>.json` memakai `overwrite: false` (atau `ifMatch` pada indeks usang) + rollback file user bila kalah balapan, sehingga satu `sub` tidak mungkin terhubung ke dua akun.
  - *Penyimpanan token onboarding*: `signupToken` tidak disimpan di `localStorage` dan otomatis hangus dalam 10 menit.
- **Tes (`node:test` tanpa jaringan)**
  - Di [test/api.test.mjs](test/api.test.mjs):
    - Google `sub` baru → `choose-username` → `google-signup` membuat akun dan mengembalikan sesi valid; `signupToken` ditolak oleh `guard()` pada `/api/data`.
    - Username bentrok → `409`, lalu coba username lain dengan `signupToken` yang sama berhasil.
    - Dua `google-signup` serentak dengan `signupToken` sama untuk dua username berbeda → hanya 1 berhasil, yang gagal ter-rollback (`users/<username>.json` tidak tertinggal).
    - `ALLOW_SIGNUP=0` menolak `google-login` akun baru dan `google-signup` dengan `403`.
    - Akun Google pertama tetap menerima `INITIAL_DATA`.
  - Di [test/app.test.mjs](test/app.test.mjs): simulasi kembali dari Google dengan `#id_token=...&state=...` untuk akun baru menampilkan form pilih username, submit berhasil masuk ke Beranda, dan hash URL langsung dibersihkan.

---

### Fitur 5: Akun Lama Menghubungkan Google dari Menu Dompet

- **File yang diubah**
  - [api/_lib.js](api/_lib.js): tambah `linkGoogleToUser(session, subId)`:
    1. Periksa `bukuuang/google/<subId>.json`: jika aktif milik pengguna lain → konflik (`409`); jika sudah aktif milik pengguna ini → idempoten (`ok`).
    2. Baca `bukuuang/users/<u>.json` (dengan ETag), pastikan `accountId(user) === session.account` dan belum terhubung ke `sub` lain (`409`).
    3. Klaim `bukuuang/google/<subId>.json` terlebih dulu (`overwrite: false`, atau `ifMatch` bila menimpa indeks usang).
    4. Perbarui `bukuuang/users/<u>.json` dengan `google: { sub: subId, linkedAt }` memakai `ifMatch: etag` (retry saat bentrok ETag seperti `revokeSession`, cek ulang `accountId`; jika gagal permanen, best-effort `del` indeks).
  - [api/auth.js](api/auth.js): tambah `mode: 'google-link'` (wajib `guard()`, verifikasi challenge `intent === 'link'` + kecocokan `u` & `account`, verifikasi ID token, panggil `linkGoogleToUser`).
  - [index.html](index.html): di `#v-akun` (menu Dompet), tambah kartu `#googleCard` (`hidden` default) menampilkan status tautan dan tombol **"Hubungkan akun Google"** (tidak tampil bila sudah terhubung).
  - [app.js](app.js):
    - Tombol di menu Dompet memanggil `POST /api/auth` `{ mode: 'google-start', intent: 'link' }` dengan `Authorization: Bearer <TOKEN>`, menyimpan `bukuUang.gauth` (`intent: 'link'`), lalu pindah halaman ke Google.
    - Saat kembali ke `/` dengan `#id_token=...&state=...` dan `intent === 'link'`, panggil `POST /api/auth` `{ mode: 'google-link', idToken, state }` memakai `TOKEN` yang tersimpan, perbarui `ME.googleLinked = true`, arahkan ke tab Dompet, dan tampilkan toast konfirmasi.
    - Segarkan status `googleLinked` dari `GET /api/auth` agar selalu akurat di semua perangkat.
  - [test/bantu/aplikasi.mjs](test/bantu/aplikasi.mjs): lengkapi mock `location` (`origin`, `pathname`, `hash`, `assign`), `history.replaceState`, dan handler `Server` untuk `GET /api/auth?mode=google` serta `google-start`/`google-login`/`google-signup`/`google-link`.
- **Bentuk data di Blob**
  - Memperbarui `bukuuang/users/<username>.json` (menambah objek `google: { sub, linkedAt }` tanpa menyentuh `salt`, `hash`, maupun `revoked`) dan menulis `bukuuang/google/<sha256(sub)>.json`.
- **Endpoint**
  - `POST /api/auth` `{ mode: "google-start", intent: "link" }` + `Authorization: Bearer <token>` → `{ state, nonce, clientId }`.
  - `POST /api/auth` `{ mode: "google-link", idToken, state }` + `Authorization: Bearer <token>` → `200 { ok: true, googleLinked: true }`, `401` jika sesi/token/state tidak sah, `409` jika Google sudah terhubung ke akun aktif lain atau akun sudah terhubung ke Google lain, `503` saat gangguan Blob.
- **Risiko keamanan**
  - *Link CSRF*: `google-link` mewajibkan tiga ikatan sekaligus: `Authorization: Bearer <token>` milik pengguna yang sedang masuk, `state` lokal di klien, dan challenge server yang mengikat `intent === 'link'`, `u`, dan `account`.
  - *Pembajakan tautan lintas akun*: `sub` yang masih terhubung ke akun aktif lain ditolak `409`.
  - *Tulis setengah jadi / bentrok dengan reset akun*: indeks Google diklaim dulu (belum aktif sampai file user ditulis), lalu file user ditulis kondisional dengan `ifMatch` dan validasi ulang `accountId` — sehingga tidak bisa menimpa akun pengganti bila akun baru saja direset.
- **Tes (`node:test` tanpa jaringan)**
  - Di [test/api.test.mjs](test/api.test.mjs):
    - Akun lama menghubungkan Google dari sesi valid → bisa masuk dengan Google maupun tetap dengan username+password.
    - Menautkan tanpa Bearer token atau dengan `state` milik akun lain → `401`.
    - Menautkan Google `sub` yang sudah aktif di akun lain → `409`; menautkan `sub` dari indeks usang (akun lamanya sudah dihapus) → berhasil (`200`).
    - Penautan yang bentrok dengan reset akun (`beforeUserWrite`) ditolak `401` dan tidak menimpa akun pengganti; gangguan Blob menghasilkan `503`.
  - Di [test/app.test.mjs](test/app.test.mjs):
    - Pengguna yang sudah masuk melihat kartu Google di menu Dompet, klik tombol memicu `location.assign` ke `accounts.google.com` dengan `response_type=id_token` & `nonce` & `state` (tanpa popup), dan kembali ke `/` dengan `#id_token=...&state=...` menyelesaikan `google-link` serta menampilkan status terhubung.
    - Kembali dengan `state` yang tidak cocok ditolak di klien tanpa memanggil server.

---

### Urutan Pelaksanaan yang Disarankan
1. Buat `api/_google.js` (JWKS cache + verifikasi RS256/klaim dengan `node:crypto`).
2. Perluas [api/_lib.js](api/_lib.js) (challenge atomik, indeks `bukuuang/google/`, `signupToken`, `checkPassword` aman untuk `hash: null`, helper create/link/lookup).
3. Perluas [api/auth.js](api/auth.js) (config + seluruh mode `google-*` + rate limit).
4. Perbarui [index.html](index.html), [app.js](app.js), [sw.js](sw.js), dan [README.md](README.md).
5. Tambahkan tes offline di [test/api.test.mjs](test/api.test.mjs), [test/bantu/aplikasi.mjs](test/bantu/aplikasi.mjs), dan [test/app.test.mjs](test/app.test.mjs), lalu jalankan `node --test test/struk.test.mjs test/api.test.mjs test/app.test.mjs`.

Kalau rencana ini sudah sesuai, beri tahu apakah mau langsung dieksekusi atau ada bagian yang ingin disesuaikan (misalnya apakah perlu tombol *Putuskan Google* di Dompet bagi akun yang masih punya password).
