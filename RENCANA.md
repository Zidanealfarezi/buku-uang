# Rencana: hapus akun

## Koreksi (mengalahkan isi rencana di bawah)
1. **Jangan** kerjakan isolasi antrean berdasarkan `account` / `bukuUang.akunId` (5.3 butir 3 dan tesnya). Reset password manual juga mengganti account, jadi catatan offline pengguna bisa hilang.
2. Penghapusan yang terputus harus bisa diselesaikan tanpa sesi: kalau login password benar, atau login Google (`selesai`) cocok, pada akun berstatus `deleting`, server menuntaskan pembersihan lalu menjawab `410 { error: 'Akun ini sudah dihapus' }` (503 kalau gagal lagi). Password salah tetap 401 seperti biasa.
3. Halaman publik tidak boleh memuat alamat kontak karangan atau placeholder. Cukup jelaskan cara menghapus lewat situs.
4. Setelah server menjawab 200, pembersihan lokal hanya untuk username itu. Data akun lain di HP yang sama harus utuh.
5. Kalau `del` bersyarat (`ifMatch`) hanya bisa satu file, hapus file bersyarat satu per satu.

Pembagian: rencana oleh Antigravity, pengerjaan oleh Codex, pemeriksaan oleh Claude Code.

---


## 1. Ringkasan Tujuan & Cakupan

Menambahkan fitur **Hapus akun permanen** yang dapat diakses dari menu **Dompet** (`#v-akun`) sekaligus memenuhi persyaratan kebijakan penghapusan akun Google Play melalui halaman web publik `hapus-akun.html`.

Saat akun dihapus permanen, server menghapus seluruh jejak akun di Vercel Blob:
1. **Data aplikasi**: `bukuuang/data/<username>.json`
2. **Cadangan harian**: seluruh objek di prefix `bukuuang/backup/<username>/` (termasuk `0.json`–`6.json`)
3. **Semua foto lampiran & foto profil**: seluruh objek di prefix `bukuuang/media/<username>/`
4. **Tautan Google**: `bukuuang/google/<g>.json` (bila ada dan masih menunjuk ke akun tersebut)
5. **Kredensial & metadata akun**: `bukuuang/users/<username>.json`
6. **Semua sesi aktif** di seluruh perangkat (langsung tidak valid sejak awal proses penghapusan)

Objek yang **tidak** dihapus:
- `bukuuang/meta.json` — menandai migrasi akun pertama agar `INITIAL_DATA` tidak disuntikkan ulang ke pendaftar baru.
- `bukuuang/batas/*` — penghitung rate-limit sementara ber-HMAC yang otomatis kedaluwarsa.

Konfirmasi identitas dibedakan menurut jenis akun:
- **Akun berpassword** (`user.hash` ada, baik terhubung Google maupun tidak): konfirmasi dengan **password**.
- **Akun khusus Google** (`!user.hash` dan `user.google` ada): konfirmasi ulang melalui **Google OAuth (PKCE)** dengan cookie tiket hapus berumur pendek.

---

## 2. Arsitektur Penghapusan Dua-Fase di Server ([api/_lib.js](api/_lib.js))

Penghapusan lintas beberapa objek di Vercel Blob tidak bersifat transaksional. Untuk menangani **permintaan bersamaan**, **kegagalan di tengah jalan**, dan **pendaftaran ulang username**, penghapusan dilakukan dalam dua fase menggunakan state tombstone `deleting` pada `bukuuang/users/<username>.json`.

### 2.1 Perubahan Model User & Validasi Sesi
- Tambahkan field opsional `deleting?: number` (timestamp `Date.now()`) pada objek user di `bukuuang/users/<username>.json`.
- Perketat pemeriksaan sesi & kredensial di [api/_lib.js](api/_lib.js):
  - `isLive(user, session)`: kembalikan `false` jika `!!user?.deleting`.
  - `checkPassword(username, password)`: tolak (`return null`) jika `!u?.hash || u.deleting` sehingga akun yang sedang dihapus tidak bisa dimasuki ulang.
  - Tambahkan helper murni `verifyPassword(user, password)` memakai `scryptSync` + `timingSafeEqual` agar verifikasi password saat hapus akun dapat berjalan pada objek `user` yang sudah dibaca (termasuk ketika retry pada status `deleting`).
  - `readGoogle(g)`: anggap link tidak aktif (`account: null`) bila `user?.deleting` bernilai truthy sehingga akun yang sedang dihapus tidak bisa login lewat Google.
  - Tambahkan `guardDelete(req, res)` (atau opsi `{ allowDeleting: true }` pada `guard`): memvalidasi token Bearer (`readToken`), memastikan `user` ada, `exp > Date.now()`, `account === accountId(user)`, dan `!(user.revoked?.[sid] > Date.now())`, **tetapi tetap mengizinkan `user.deleting` ada**.
    - Efeknya: semua endpoint biasa (`/api/data`, `/api/media`, `/api/scan`, `/api/auth` GET/logout, `/api/google` putus/mulai-hubung) tetap memakai `guard()` dan langsung menolak `401`, sementara pemilik sesi yang sama masih bisa mengulangi permintaan hapus bila upaya sebelumnya gagal di tengah jalan (`503`).
- Perbarui `readBlob` dan `writeJson` agar mengembalikan `{ data, etag, url }` / `{ etag, url }` (nilai balik `put` dari `@vercel/blob`), serta impor `del`, `list`, dan `BlobNotFoundError` dari `@vercel/blob`.

### 2.2 Fase 1 — Penguncian Atomik & Pencabutan Seluruh Sesi
Fungsi `beginDeleteAccount(session)` / `deleteAccount(session)`:
1. Baca `cur = await readUser(u)`.
   - Jika `!cur` atau `accountId(cur.data) !== session.account`: akun sudah hilang atau telah diganti akun baru -> kembalikan hasil `{ ok: true, alreadyGone: true }` hanya jika dipanggil pada alur retry yang tervalidasi, atau `false` (`401`) sebelum validasi.
2. Jika `!cur.data.deleting`:
   - Tulis `deleting: Date.now()` ke `bukuuang/users/<u>.json` melalui `changeUser` dengan conditional write (`ifMatch: cur.etag`).
   - Simpan `hash`, `salt`, dan `google` selama fase 2 berlangsung (jangan dihapus dulu) agar retry setelah kegagalan sementara tetap bisa memverifikasi `accountId`, password, atau `google`, dan agar `google/<g>.json` tetap diketahui untuk dihapus.
   - Begitu penulisan `deleting` berhasil:
     - **Seluruh sesi di semua perangkat langsung invalid** (`isLive` -> `false`).
     - **Username `<u>` tetap terkunci**: `createUser` melihat file user masih ada dan menolak pendaftaran ulang.

### 2.3 Fase 2 — Pembersihan Idempoten Semua Artefak & Penghapusan User
Fungsi `purgeDeletingAccount(u, cur)`:
1. **Hapus data utama**:
   - `del(dataPath(u))` (abaikan `BlobNotFoundError`).
2. **Hapus semua cadangan harian**:
   - Loop `list({ prefix: 'bukuuang/backup/' + u + '/', cursor, limit: 1000 })` sampai `!hasMore`.
   - Wajib menyertakan garis miring akhir (`/`) pada `prefix` agar akun `budi` tidak pernah menyentuh `budi2`.
   - Hapus dalam batch (mis. 100 item per panggilan `del(batch)`).
3. **Hapus semua foto lampiran & foto profil**:
   - Loop `list({ prefix: 'bukuuang/media/' + u + '/', cursor, limit: 1000 })` sampai `!hasMore`, hapus dalam batch per 100 item.
4. **Hapus tautan Google secara kondisional**:
   - Jika `cur.data.google` ada, baca `link = await readBlob(googlePath(cur.data.google))`.
   - Hanya jika `link && link.data.u === u`: panggil `del(googlePath(cur.data.google), { ifMatch: link.etag })`.
   - Abaikan `BlobNotFoundError`. Jika `BlobPreconditionFailedError`, baca ulang: bila sudah menunjuk ke username lain, biarkan; bila masih menunjuk `u`, ulangi hingga 3 kali.
5. **Hapus file kredensial user secara kondisional (langkah paling akhir)**:
   - Panggil `del(userPath(u), { ifMatch: cur.etag })`.
   - Abaikan `BlobNotFoundError`. Jika `BlobPreconditionFailedError`, baca ulang `readUser(u)`: jika `null` atau `accountId !== account`, anggap sudah selesai (karena proses paralel lain telah menyelesaikannya); jika masih `account` sama dengan `deleting`, ulangi `del` dengan `etag` terbaru.

---

## 3. Penanganan Edge Case Kritis di Server

### 3.1 Permintaan yang Berjalan Bersamaan (Concurrency)
- **Dua permintaan hapus akun serentak** (klik ganda atau dua perangkat sekaligus):
  - Permintaan pertama berhasil menandai `deleting` via `ifMatch`.
  - Permintaan kedua melihat `deleting` sudah ada pada `account` yang sama -> menjalankan Fase 2 secara idempoten. Semua `del` menoleransi `BlobNotFoundError`, dan `del(userPath, { ifMatch })` hanya menghapus tepat versi `deleting` tersebut. Keduanya berakhir aman tanpa pernah menghapus akun baru.
- **`POST /api/data` berjalan bersamaan dengan hapus akun** ([api/_lib.js](api/_lib.js), [api/data.js](api/data.js)):
  - Ubah `changeData(u, change, session)` agar menerima `session`:
    1. **Pre-check di setiap iterasi loop**: baca `getUser(u)` dan pastikan `isLive(user, session)`; jika tidak, lempar error `AUTH_DEAD` -> [api/data.js](api/data.js) balas `401 { error: 'login' }`.
    2. Simpan hasil `{ etag }` dari penulisan backup (jika menulis backup) dan penulisan `dataPath(u)`.
    3. **Post-write check**: baca ulang `getUser(u)` setelah `writeJson(dataPath(u))` selesai. Jika `!isLive(userAfter, session)`:
       - Hapus balik tepat versi yang barusan ditulis dengan `del(dataPath(u), { ifMatch: dataPut.etag })` (dan `del(backupPath, { ifMatch: backupPut.etag })` jika baru ditulis).
       - Karena menggunakan `ifMatch` milik tulisan ini sendiri, operasi cleanup ini **tidak mungkin** menghapus data milik akun baru yang mendaftar ulang!
       - Lempar `AUTH_DEAD` -> balas `401 { error: 'login' }`.
- **`POST /api/media` berjalan bersamaan dengan hapus akun** ([api/media.js](api/media.js)):
  - Tangkap `{ etag }` dari `put(path(u, id), ...)`.
  - **Post-write check**: cek `isLive(await liveUser(u), session)`. Jika `false`:
    - Segera hapus foto yang barusan diunggah dengan `del(path(u, id), { ifMatch: putRes.etag }).catch(() => {})`.
    - Balas `401 { error: 'login' }`.
- **`GET /api/data`, `GET/DELETE /api/media`, `POST /api/scan`, `POST /api/auth` (logout), `POST /api/google` (hubungkan/putus)**:
  - Semuanya melalui `guard()` yang menolak begitu `deleting` diset.
  - `linkGoogle` dan `revokeSession` menggunakan `changeUser` dengan `ifMatch` dan cek `isLive(d, session)`, sehingga penulisan yang sedang berlangsung akan bentrok ETag, membaca ulang status `deleting`, dan batal sendiri tanpa menimpa tombstone.

### 3.2 Kegagalan di Tengah Jalan (Partial Failure & Recovery)
- Jika kegagalan terjadi **sebelum** Fase 1 (mis. verifikasi password / gangguan baca Blob): akun tetap utuh, server balas `401`/`403`/`429`/`503`.
- Jika kegagalan terjadi **di tengah Fase 2** (mis. `list` atau `del` gagal karena gangguan Blob / timeout):
  - Server mengembalikan `503 { error: 'Gagal menghapus akun sepenuhnya. Coba lagi sebentar' }`.
  - State tetap aman: semua sesi sudah diblokir (`user.deleting` aktif), username tetap terkunci, data tidak bisa diakses lagi.
  - **Pemulihan oleh pengguna**:
    - Akun berpassword: klien tetap di dialog hapus (tidak auto-`signOut` pada `503`) sehingga user bisa menekan "Coba lagi" dengan password yang sama -> `guardDelete` + `verifyPassword` lolos -> Fase 2 dilanjutkan sampai tuntas.
    - Akun khusus Google: cookie `__Host-cashlog-hapus` **tidak dihapus** saat server mengembalikan `503`, sehingga user bisa langsung menekan "Coba lagi" selama masa berlaku cookie (5 menit) tanpa perlu bolak-balik ke Google.
  - **Pemulihan otomatis untuk tombstone usang (jika pengguna menutup tab dan tidak pernah retry)**:
    - Definisikan `DELETE_STALE_MS = 5 * 60e3` (5 menit).
    - Di `createUser(username, ...)`: jika `readUser(username)` menemukan `cur.data.deleting`:
      - Bila `Date.now() - cur.data.deleting < DELETE_STALE_MS`: tolak pendaftaran (`return false` / status `409`).
      - Bila sudah usang (`>= DELETE_STALE_MS`): jalankan `purgeDeletingAccount(username, cur)` untuk menuntaskan pembersihan sisa data/backup/media/google dan `del(userPath, { ifMatch: cur.etag })`, lalu lanjutkan pendaftaran baru secara bersih!
    - Di `claimGoogle(g, u)`: jika `link` menunjuk ke user yang sedang `deleting` dan masih `< DELETE_STALE_MS`, kembalikan `false` (`409`); jika sudah usang, jalankan `purgeDeletingAccount` pada user lama itu terlebih dahulu (atau izinkan penimpaan link setelah `readGoogle` mengonfirmasi tidak aktif).

### 3.3 Username yang Didaftarkan Ulang (Re-registration)
- Setelah hapus akun permanen selesai, `users/<u>.json`, `data/<u>.json`, `backup/<u>/*`, `media/<u>/*`, dan `google/<g>.json` semuanya sudah hilang.
- Pendaftaran ulang dengan username `<u>` membuat `salt` baru -> `accountId` baru -> token dari akun lama **selalu ditolak (`401`)**.
- Karena data, cadangan, dan foto sudah dihapus tuntas (dan dilindungi post-write check + tombstone), pemilik baru username `<u>` memulai dari keadaan kosong total (tidak mewarisi transaksi, cadangan, foto, maupun tautan Google lama).
- **Kompatibilitas fitur "Lupa password" (reset manual)**:
  - Reset manual di dashboard Vercel hanya menghapus `bukuuang/users/<u>.json` (tanpa melalui `deleting`).
  - Saat daftar ulang setelah reset manual, `readUser(u)` mengembalikan `null`, sehingga `createUser` langsung membuat user baru dan `data/<u>.json` lama tetap terjaga sesuai perilaku dan tes eksisting di [test/api.test.mjs](test/api.test.mjs).

---

## 4. Kontrak API & Alur Konfirmasi

### 4.1 [api/auth.js](api/auth.js)
1. **`GET /api/auth`** (Bearer token):
   - Tetap mengembalikan `{ username, name, token }`, ditambah `sandi: !!user.hash` (backward-compatible).
2. **`POST /api/auth` dengan `{ mode: 'delete', password }`** (Bearer token):
   - Gunakan `guardDelete(req, res)`.
   - Jika `!session.user.hash`: balas `409 { error: 'Akun ini masuk lewat Google. Konfirmasi ulang lewat Google untuk menghapus akun' }`.
   - Terapkan rate limit yang sama seperti login/hubung Google:
     - `[['ip:' + ip, 20, 15 * MENIT], ['user:' + session.u, 50, 60 * MENIT]]` via `allowAttempts`.
   - Validasi `password` (string, `<= 128` karakter) dengan `verifyPassword(session.user, password)`:
     - Jika salah: `await sleep(800)` lalu balas `403 { error: 'Password salah' }` (menggunakan `403`, bukan `401`, agar klien tidak keliru menganggap sesi expired dan langsung `signOut`).
   - Jika benar: `refundAttempt` untuk kedua kunci batas, lalu jalankan `deleteAccount(session)`.
   - Jika `deleteAccount` selesai -> balas `200 { ok: true }`.
   - Jika gagal di Blob -> log error dan balas `503 { error: 'Gagal menghapus akun sepenuhnya. Coba lagi sebentar' }`.

### 4.2 [api/google.js](api/google.js)
Tambahkan cookie tersegel khusus: `const HAPUS = '__Host-cashlog-hapus';` (purpose tersendiri di `seal`/`unseal`, TTL 5 menit, `HttpOnly; Secure; SameSite=Lax`).

1. **`GET /api/google`** (tanpa query `state`):
   - Tanpa `Authorization`: tetap `{ enabled: aktif }`.
   - Dengan `Authorization`: jalankan `guard(req, res)` dan balas `{ enabled: aktif, terhubung: !!s.user.google, sandi: !!s.user.hash }` (meskipun `aktif === false`, agar frontend selalu mengetahui apakah akun punya password atau Google-only).
2. **`POST /api/google` dengan `{ mode: 'mulai', aksi: 'hapus' }`** (Bearer token):
   - Pastikan Google aktif (`aktif === true`); bila tidak, balas `404 { error: 'Login Google belum diaktifkan' }`.
   - Validasi dengan `guardDelete(req, res)`.
   - Pastikan akun khusus Google: jika `s.user.hash || !s.user.google`, balas `409 { error: 'Gunakan password untuk menghapus akun ini' }`.
   - Buat `alur = { state: acak(), nonce: acak(), verifier: acak(), aksi: 'hapus', sesi: { u: s.u, sid: s.sid, account: s.account, exp: s.exp } }`.
   - Set cookie `ALUR` (10 menit) dan kembalikan `{ url }` ke Google OAuth dengan `prompt: 'select_account'` (catatan: hindari `prompt: 'login'` karena tidak didukung Google OAuth).
3. **`GET /api/google?code&state`** (`kembali`):
   - Bila `alur.aksi === 'hapus'`:
     - Tukar `code` -> `orang = { g, name }`.
     - Validasi `alur.sesi` terhadap `liveUser(alur.sesi.u)` (izinkan status `deleting` jika `accountId` cocok, `exp > Date.now()`, dan `sid` tidak dicabut).
     - Pastikan `user.google === orang.g` dan `!user.hash`:
       - Jika Google berbeda (`user.google !== orang.g`): redirect ke `/?google=beda` tanpa membuat cookie `HAPUS`.
       - Jika sesi sudah tidak valid: redirect ke `/?google=gagal`.
     - Jika cocok: set cookie `HAPUS = seal({ u: alur.sesi.u, sid: alur.sesi.sid, account: alur.sesi.account, g: orang.g }, HAPUS, 5 * MENIT)` dan redirect `302` ke `/?google=hapus`.
     - **Tidak ada penghapusan pada request `GET`** (menghindari destructive GET, CSRF, dan memungkinkan retry jika `503`).
4. **`POST /api/google` dengan `{ mode: 'hapus' }`** (Bearer token + cookie `HAPUS`):
   - Validasi sesi dengan `guardDelete(req, res)`.
   - Baca `tiket = baca(req, HAPUS)`:
     - Jika kosong/kedaluwarsa -> balas `401 { error: 'Konfirmasi Google sudah habis. Ulangi dari menu Dompet' }` (jangan pakai pesan `'login'` yang memicu `signOut`, atau pakai status `403` `{ error: 'Konfirmasi Google sudah habis. Ulangi dari menu Dompet' }` agar sesi tetap utuh dan user tinggal ulangi!). **Putuskan pakai `403`** untuk tiket hapus tidak valid/kedaluwarsa.
   - Verifikasi kesesuaian penuh:
     - `tiket.u === s.u && tiket.sid === s.sid && tiket.account === s.account && tiket.g === s.user.google && !s.user.hash`.
     - Jika tidak cocok: hapus cookie `HAPUS` dan balas `403 { error: 'Konfirmasi Google tidak cocok dengan akun ini' }`.
   - Jalankan `deleteAccount(s)`:
     - Jika sukses: set `Set-Cookie: hapusCookie(HAPUS)` dan balas `200 { ok: true }`.
     - Jika gagal sementara (`503`): **pertahankan cookie `HAPUS`** dan balas `503 { error: 'Gagal menghapus akun sepenuhnya. Coba lagi sebentar' }` agar tombol "Coba lagi" langsung berhasil tanpa redirect ulang.

---

## 5. Perubahan Frontend ([index.html](index.html) & [app.js](app.js))

### 5.1 Tampilan Menu Dompet ([index.html](index.html))
- Di dalam `<section id="v-akun">`, tambahkan kartu atau tombol terpisah di bawah `#logout` (dipisahkan secara visual agar tidak tertekan tak sengaja saat ingin Keluar):
  - Contoh: `<div class="card"><b>Hapus akun</b><p class="hint">Menghapus akun, semua catatan, cadangan, dan foto secara permanen.</p><button type="button" class="del" id="hapusAkun">Hapus akun permanen</button></div>`
  - Tambahkan juga tautan info kebijakan `<a href="/hapus-akun.html">` kecil di kartu tersebut atau di bawah form login jika membantu navigasi pengguna.
- Di [app.js](app.js), tambahkan `'hapusAkun'` ke daftar fallback elemen DOM (bersama `'gMasuk','gInfo','passBox','gKartu','gStatus','gBtn'`) agar `app.js` baru tidak error bila dipasangkan dengan `index.html` lama dari cache.

### 5.2 Status Jenis Akun & Alur UI di [app.js](app.js)
- Simpan state `akunSandi` (`null | boolean`, diisi dari `muatGoogle()` / `GET /api/google` yang kini selalu mengembalikan `sandi` saat ber-Bearer, dan di-reset ke `null` saat `signOut`).
- Saat tombol `#hapusAkun` diklik:
  1. Jika `akunSandi === null`: panggil `muatGoogle()` dulu (atau jika offline/gagal, tampilkan pesan bahwa penghapusan akun memerlukan koneksi internet).
  2. Hitung perubahan offline yang tertunda: `const tertunda = antre(sesi).length;`.
  3. **Jika akun berpassword (`akunSandi === true`)**:
     - Buka dialog `dlg('Hapus akun permanen', ...)`:
       - Tampilkan daftar ringkas yang dihapus permanen (catatan, dompet, hutang, paket COD, cadangan, semua foto, tautan Google, dan sesi di semua perangkat) serta anjuran unduh Excel terlebih dahulu.
       - Jika `tertunda > 0` atau `hanyaMem()`: tampilkan peringatan tegas bahwa `tertunda` perubahan offline belum terkirim akan ikut hilang.
       - Input `<input type="password" name="pw" autocomplete="current-password" required>` untuk konfirmasi password.
       - Tombol aksi merah (mis. kelas `.save` dengan gaya danger atau `.del` solid) `Hapus permanen` dan pesan status error inline di dialog (jangan tutup dialog saat submit async gagal!).
     - Catatan teknis `dlg()` di [app.js](app.js): saat ini handler submit `#dF` memanggil `tutup()` secara sinkron begitu `dSub(v)` tidak mengembalikan string. Perlu mendukung dialog async (mis. mengembalikan simbol/flag `'tahan'` atau menunda `tutup()` jika `dSub` mengembalikan Promise / `false`) agar tombol bisa di-disable (`Menghapus…`), error (`Password salah`, `Terlalu banyak percobaan`, `503` dengan tombol Coba lagi) tetap tampil di dalam dialog, dan dialog baru ditutup saat sukses.
  4. **Jika akun khusus Google (`akunSandi === false`)**:
     - Jika `!gAktif`: tampilkan pesan error bahwa konfirmasi Google sedang tidak aktif di server.
     - Jika `hanyaMem()`: beri peringatan khusus bahwa navigasi ke Google akan memuat ulang halaman dan catatan di memori akan hilang (harus tetap izinkan karena user memang mau menghapus akun permanen, cukup tampilkan peringatan eksplisit di dialog).
     - Buka dialog peringatan yang sama dengan tombol `Konfirmasi lewat Google`.
     - Saat dikonfirmasi: kunci sinkronisasi, panggil `POST /api/google { mode: 'mulai', aksi: 'hapus' }` -> `location.assign(r.url)`.
- **Saat kembali dari Google ke `/?google=hapus` atau `/?google=beda`**:
  - Tambahkan entri ke `GPESAN`: `beda: 'Pilih akun Google yang terhubung ke akun Cashlog ini'`.
  - Ketika `gHasil === 'hapus'` dan `TOKEN && ME`:
    - **Jangan jalankan `pull()` otomatis dulu** di `masuk(true)` selama dialog konfirmasi akhir hapus akun terbuka (mencegah antrean offline ikut terkirim saat user justru hendak menghapus akun!).
    - Buka dialog konfirmasi akhir: `"Akun Google terverifikasi. Hapus akun <username> dan seluruh datanya secara permanen?"` (beserta peringatan jika ada `antre(sesi).length > 0`), dengan tombol `Hapus permanen` dan `Batal`.
    - Jika user menekan `Batal`: tutup dialog dan jalankan `pull()` normal.
    - Jika user menekan `Hapus permanen`: panggil `POST /api/google { mode: 'hapus' }` dengan Bearer token:
      - Jika `503`: tampilkan pesan `"Gagal menghapus akun sepenuhnya. Coba lagi sebentar"` dan aktifkan kembali tombol untuk retry langsung (cookie `HAPUS` masih ada).
      - Jika `403`: tampilkan pesan error dari server (mis. waktu konfirmasi habis) dan tawarkan mulai ulang.
      - Jika `200`: jalankan pembersihan lokal menyeluruh dan keluar ke layar login dengan pesan `"Akun dan seluruh data sudah dihapus permanen"`.

### 5.3 Penanganan Antrean Offline & Pembersihan Lokal Menyeluruh
1. **Sinkronisasi selama proses hapus**:
   - Tambahkan flag `sedangHapus` pada objek `sesi`.
   - Saat proses hapus dimulai:
     - `clearTimeout(sesi.retry); clearTimeout(sesi.bersih);`
     - Jalankan request hapus setelah menunggu `sesi.chain` selesai dan di dalam `navigator.locks.request(pref(s), ...)` (jika didukung) agar tidak ada `POST /api/data` dari tab ini atau tab lain yang berpacu dengan penghapusan.
     - Blokir `flush()`/`pull()`/`ops()` sementara `sesi.sedangHapus === true`.
   - Jika request hapus gagal dengan error non-destruktif (mis. password salah `403`, rate limit `429`, offline sebelum mencapai server): kembalikan `sesi.sedangHapus = false` agar aplikasi tetap normal.
   - Jika request hapus gagal dengan `503`: tetap tahan `sedangHapus = true` selama dialog retry terbuka (karena server mungkin sudah menandai `deleting`); jika user menutup dialog, biarkan request berikutnya mendeteksi status sesi.
2. **Fungsi `bersihkanLokalAkun(u)` saat hapus akun berhasil (`200`)**:
   - Berbeda dari `logout` biasa (yang menyimpan antrean offline), hapus akun permanen **WAJIB** menghapus seluruh data lokal milik `u`:
     - Semua key `localStorage` dan `mem`/`sudah` dengan prefix `bukuUang.op.<u>:`
     - Semua key `localStorage` dan `mem`/`sudah` dengan prefix `bukuUang.foto.<u>:`
     - `bukuUang.antre.<u>` (format antrean lama)
     - `bukuUang.v1.<u>` dan `bukuUang.v1`
     - `bukuUang.akunId.<u>`
     - Preferensi dompet terakhir (`bukuUang.akun.out`, `bukuUang.akun.in`, `bukuUang.akun.mv`, `bukuUang.akun.paket`)
     - `bukuUang.token`, `bukuUang.me`, `bukuUang.baru` (dengan guard: hanya jika `bukuUang.me?.username === u`, agar tidak menghapus sesi akun lain yang kebetulan baru login di tab lain)
   - Panggil `URL.revokeObjectURL` untuk setiap blob URL di `fotoCache` lalu kosongkan `fotoCache`.
   - **Broadcast ke tab lain**: tulis `ls.set('bukuUang.terhapus', { u, at: Date.now() })` lalu `ls.del('bukuUang.terhapus')`. Di listener `storage` [app.js](app.js): jika `e.key === 'bukuUang.terhapus'` dan `sesi.u === payload.u`, tab lain langsung membatalkan timer, membersihkan `mem`/`sudah` milik `u`, dan keluar ke layar login dengan pesan akun dihapus.
3. **Perlindungan antrean offline di perangkat lain bila username didaftarkan ulang**:
   - Ekstrak `account` dari payload token Bearer (`bacaAkunToken(TOKEN)` — parse segmen base64url pertama jika format `body.sig`, fallback `''` untuk token uji non-JWT) dan simpan di `sesi.account`.
   - Saat menulis item antrean di `ops()`, sertakan `account: sesi.account` (jika non-kosong).
   - Saat `masuk()` dan `antre()` membaca antrean untuk `u`:
     - Jika `sesi.account` ada dan ditemukan item antrean dengan `item.account && item.account !== sesi.account` (atau `ls.get('bukuUang.akunId.' + u)` tersimpan dan berbeda dari `sesi.account` dengan data server kosong): buang item antrean milik `account` lama tersebut agar catatan offline dari pemilik lama di perangkat lain **tidak pernah** terkirim ke akun baru yang mendaftar ulang username yang sama.
     - Simpan `ls.set('bukuUang.akunId.' + u, sesi.account)` setiap kali berhasil masuk dengan `sesi.account` valid.

---

## 6. Halaman Web Publik `hapus-akun.html` & Perbaikan [sw.js](sw.js)

### 6.1 Halaman Publik `hapus-akun.html` (Syarat Google Play)
Buat file statis mandiri `hapus-akun.html` di root proyek (`/hapus-akun.html`):
- **Dapat diakses publik tanpa login** dan tanpa ketergantungan JavaScript maupun API.
- **Tidak memakai `<meta name="robots" content="noindex">`** (tetap dapat diverifikasi publik/reviewer Google Play).
- Menggunakan gaya visual konsisten dengan [index.html](index.html) (tema terang/gelap `light-dark`, mobile-friendly, Plus Jakarta Sans / system-ui).
- Konten wajib sesuai kebijakan Data Deletion Google Play:
  1. **Identitas aplikasi**: Cashlog (sesuai nama aplikasi di Google Play).
  2. **Cara menghapus akun dari dalam aplikasi** (langkah bernomor jelas):
     - Buka Cashlog -> masuk ke akun -> buka menu **Dompet** -> ketuk **Hapus akun permanen**.
     - Untuk akun berpassword: masukkan password lalu konfirmasi penghapusan.
     - Untuk akun yang dibuat lewat Google: lakukan konfirmasi ulang melalui Google lalu konfirmasi penghapusan.
     - Sertakan tombol tautan langsung **Buka Cashlog** (`href="/"`).
  3. **Daftar data yang dihapus segera & permanen**:
     - Profil & kredensial akun (username, nama, hash password, foto profil)
     - Seluruh catatan keuangan (dompet, transaksi, hutang/piutang, transaksi rutin, paket COD, kategori, batas belanja)
     - Seluruh cadangan harian (hingga 7 hari terakhir)
     - Seluruh foto lampiran (foto struk, album foto, foto profil)
     - Tautan akun Google dan seluruh sesi login di semua perangkat
  4. **Data yang tidak disimpan / retensi sementara**:
     - Menjelaskan bahwa tidak ada data pribadi/keuangan yang dipertahankan setelah penghapusan selesai.
     - Menjelaskan penghitung batas percobaan keamanan sementara (ber-hash, tanpa data pribadi mentah, kedaluwarsa otomatis 15–60 menit) serta catatan lokal/offline pada perangkat lain yang otomatis terputus saat aplikasi dibuka kembali.
  5. **Bantuan bila tidak bisa masuk ke akun**:
     - Menjelaskan opsi bantuan / kontak pengembang (placeholder email/kontak dukungan yang mudah disesuaikan) bagi pengguna yang lupa akses atau tidak lagi memiliki perangkat.

### 6.2 Perbaikan Service Worker ([sw.js](sw.js))
**Bug kritis saat ini di [sw.js](sw.js) baris 9–11**:
```js
const kunci = e.request.mode === 'navigate' ? '/' : u.pathname;
```
Karena semua navigasi dipaksa memakai kunci `'/'`:
1. Membuka `/hapus-akun.html` ketika offline/lambat malah menampilkan `index.html` dari cache.
2. Membuka `/hapus-akun.html` saat online malah **menimpa cache `'/'` dengan isi `hapus-akun.html`**, merusak app shell utama!

**Perbaikan yang direncanakan pada [sw.js](sw.js)**:
1. Naikkan versi cache `C` dari `'cashlog-2027-17'` ke `'cashlog-2027-18'` agar cache lama dibersihkan saat aktivasi.
2. Tambahkan `'/hapus-akun.html'` ke array `INTI` (atau layani langsung jaringan dengan cache sendiri) — dengan memasukkan `'/hapus-akun.html'` ke `INTI` dan memperbaiki pemetaan kunci:
   - Biarkan `/api/*` dan `/.well-known/*` langsung ke jaringan (`return`).
   - Petakan kunci berdasarkan `u.pathname`, **bukan** memaksa semua `mode === 'navigate'` ke `'/'`:
     ```js
     const kunci = (u.pathname === '/' || u.pathname === '/index.html') ? '/' : u.pathname;
     ```
   - Hanya simpan ke cache bila `r.ok && !r.redirected && INTI.includes(kunci)` **dan** untuk `'/'` hanya saat `u.pathname === '/' || u.pathname === '/index.html'`.
   - Jika `u.pathname === '/hapus-akun'` (tanpa `.html`, bila diakses lewat clean URL): `kunci` adalah `'/hapus-akun'` (tidak ada di `INTI`), sehingga SW langsung mengambil dari jaringan (`return net`) tanpa fallback ke `'/'` dan tanpa menimpa cache `'/'`.
   - Jika `u.pathname === '/hapus-akun.html'`: `kunci` adalah `'/hapus-akun.html'`, sehingga saat online mengambil versi terbaru & memperbarui cache `'/hapus-akun.html'`, dan saat lambat/offline tetap menampilkan halaman `hapus-akun.html` (tidak pernah tertukar dengan `index.html`).

---

## 7. Daftar File yang Akan Ditambah / Diubah

| File | Jenis | Ringkasan Perubahan |
|---|---|---|
| [api/_lib.js](api/_lib.js) | Ubah | Tambah `del`/`list`/`BlobNotFoundError`; dukung `deleting` di `isLive`, `checkPassword`, `readGoogle`, `createUser`, `claimGoogle`; tambah `verifyPassword`, `guardDelete`, `deleteAccount`, `purgeDeletingAccount`; perbarui `changeData` dengan `session`, pre-check & post-write check + rollback kondisional (`ifMatch`). |
| [api/auth.js](api/auth.js) | Ubah | Tambah `sandi` di `GET /api/auth`; tambah `POST /api/auth { mode: 'delete', password }` dengan `guardDelete`, rate limiting, verifikasi password, dan `deleteAccount`. |
| [api/google.js](api/google.js) | Ubah | Kembalikan `{ enabled, terhubung, sandi }` saat ada Bearer meski Google mati; tambah alur re-auth hapus akun (`mode: 'mulai', aksi: 'hapus'`, callback `/?google=hapus` / `/?google=beda` dengan cookie `__Host-cashlog-hapus`, dan `mode: 'hapus'`). |
| [api/data.js](api/data.js) | Ubah | Teruskan `session` ke `changeData(u, ..., session)` dan tangani error `AUTH_DEAD` sebagai `401 { error: 'login' }`. |
| [api/media.js](api/media.js) | Ubah | Pada `POST /api/media`, simpan `etag` dari `put`, lakukan post-write check `isLive(await liveUser(u), session)`, dan hapus balik (`del` dengan `ifMatch`) + balas `401` bila akun sedang/sudah dihapus. |
| [index.html](index.html) | Ubah | Tambah bagian/tombol `#hapusAkun` (Hapus akun permanen) dan tautan ke `/hapus-akun.html` di menu Dompet (`#v-akun`), serta gaya tombol bahaya bila diperlukan. |
| [app.js](app.js) | Ubah | Fallback `#hapusAkun`; simpan `akunSandi` & `sesi.account`; dukung dialog async; alur hapus akun password & re-auth Google (`?google=hapus`, `?google=beda`); tunda `pull()` saat kembali dari `?google=hapus`; kunci sinkronisasi selama hapus; `bersihkanLokalAkun(u)` + broadcast lintas tab; isolasi antrean offline berdasarkan `account`. |
| `hapus-akun.html` | Baru | Halaman web publik mandiri (syarat Google Play) berisi panduan hapus akun, daftar data yang dihapus, retensi, dan tautan buka aplikasi. |
| [sw.js](sw.js) | Ubah | Naikkan versi cache ke `cashlog-2027-18`; perbaiki bug pemetaan `kunci` navigasi agar `/hapus-akun.html` (dan URL non-root lain) tidak pernah disajikan `index.html` maupun menimpa cache `'/'`; tambahkan `'/hapus-akun.html'` ke `INTI`; bypass `/.well-known/`. |
| [test/api.test.mjs](test/api.test.mjs) | Ubah | Lengkapi mock `@vercel/blob` (`list`, `BlobNotFoundError`, `ifMatch` pada `del`, return `etag` dari `put`) + tambah tes hapus akun password, concurrency, partial failure, dan re-registration. |
| [test/google.test.mjs](test/google.test.mjs) | Ubah | Lengkapi mock `@vercel/blob` + tambah tes re-auth Google untuk hapus akun, akun Google salah, cookie kedaluwarsa, retry saat `503`, dan blokir akun berpassword. |
| [test/bantu/aplikasi.mjs](test/bantu/aplikasi.mjs) | Ubah | Tambah mock endpoint hapus akun (`POST /api/auth` `mode: 'delete'`, `POST /api/google` `aksi: 'hapus'` & `mode: 'hapus'`, respons `GET /api/google` dengan `sandi`) serta opsi simulasi `503`/`403`. |
| [test/app.test.mjs](test/app.test.mjs) | Ubah | Tambah tes UI & alur frontend hapus akun (password, Google-only, offline, antrean tertunda, pembersihan `localStorage`/memori, lintas tab, kompatibilitas `index.html` lama). |
| `test/sw.test.mjs` | Baru | Uji unit untuk [sw.js](sw.js) (navigasi `/hapus-akun.html` online/offline, perlindungan cache `'/'`, bypass `/api/`) dan verifikasi konten wajib `hapus-akun.html`. |
| [README.md](README.md) | Ubah | Dokumentasikan fitur hapus akun permanen, `hapus-akun.html`, dan tambahkan `test/sw.test.mjs` ke perintah uji. |

---

## 8. Rencana Pengujian

Jalankan seluruh suite dengan:
`node --test test/struk.test.mjs test/api.test.mjs test/app.test.mjs test/google.test.mjs test/android.test.mjs test/sw.test.mjs`

### 8.1 Tes API & Concurrency ([test/api.test.mjs](test/api.test.mjs))
1. **Hapus akun berpassword penuh**:
   - Siapkan akun dengan `users/u.json`, `data/u.json`, 7 file `backup/u/0..6.json`, >100 foto `media/u/*.jpg` (uji pagination `list`), `google/<g>.json`, dan akun tetangga `pengguna2` (uji keamanan prefix `backup/pengguna/` & `media/pengguna/`).
   - Verifikasi semua file milik `pengguna` terhapus, file milik `pengguna2` dan `bukuuang/meta.json` utuh, dan seluruh sesi perangkat lain langsung ditolak `401` pada `/api/auth`, `/api/data`, `/api/media`, `/api/scan`.
2. **Validasi password & rate limit**:
   - Password salah mengembalikan `403`, menghabiskan jatah rate limit, dan diblokir `429` setelah 20x per IP / 50x per user.
   - Password benar me-refund attempt dan mengembalikan `200 { ok: true }`.
   - Akun khusus Google yang memanggil `POST /api/auth { mode: 'delete' }` ditolak `409`.
3. **Permintaan bersamaan (Concurrency)**:
   - Dua permintaan `mode: 'delete'` serentak pada akun yang sama tidak gagal dan tidak menyisakan artefak.
   - `POST /api/data` yang lolos `guard()` lalu berpacu dengan `mode: 'delete'` (disimulasikan dengan hook jeda sebelum/sesudah write): hasil akhir tetap bersih tanpa `data/u.json` maupun `backup/u/*.json` tersisa, dan `POST /api/data` mengembalikan `401`.
   - `POST /api/media` yang lolos `guard()` lalu berpacu dengan `mode: 'delete'`: foto yang baru diunggah langsung terhapus balik via `ifMatch` dan mengembalikan `401`.
   - `POST /api/auth { mode: 'logout' }` bersamaan dengan `mode: 'delete'` tidak membatalkan status `deleting`.
4. **Kegagalan di tengah jalan (Partial failure & recovery)**:
   - Simulasikan `del` gagal pada salah satu foto -> `mode: 'delete'` balas `503`.
   - Verifikasi saat status setengah terhapus: `users/u.json` masih ada dengan `deleting`, login (`login`) ditolak `401`, `/api/data` ditolak `401`, dan pendaftaran ulang (`signup`) username yang sama ditolak `409`.
   - Setelah gangguan Blob pulih, retry `mode: 'delete'` dengan sesi & password yang sama berhasil (`200`) dan membersihkan seluruh sisa file.
   - Simulasikan retry tidak pernah dilakukan lalu waktu maju >5 menit (`DELETE_STALE_MS`): `signup` username yang sama menuntaskan pembersihan sisa file lama dan membuat akun baru yang benar-benar kosong.
5. **Pendaftaran ulang username (Re-registration)**:
   - Setelah hapus permanen sukses, `signup` username yang sama berhasil, data kosong, media lama tidak ada (`404`), token sesi akun lama tetap `401`, dan `INITIAL_DATA` (bila diset) tidak disuntikkan ulang karena `meta.json` tetap ada.
   - Tes lama reset manual ("Lupa password" dengan menghapus `users/u.json` saja) tetap lulus dan mempertahankan `data/u.json`.

### 8.2 Tes Re-auth Google ([test/google.test.mjs](test/google.test.mjs))
1. **Alur lengkap akun khusus Google**:
   - `POST /api/google { mode: 'mulai', aksi: 'hapus' }` -> callback `GET /api/google?code&state` -> redirect `/?google=hapus` dan menyetel cookie `__Host-cashlog-hapus` (akun **belum** terhapus pada tahap `GET`).
   - `POST /api/google { mode: 'hapus' }` dengan Bearer + cookie -> menghapus `users`, `data`, `backup`, `media`, `google/<g>.json`, membersihkan cookie `HAPUS`, balas `200 { ok: true }`.
   - Login ulang dengan akun Google yang sama setelah dihapus dianggap akun baru (`{ baru: true }`).
2. **Penolakan keamanan**:
   - Akun berpassword memanggil `mode: 'mulai', aksi: 'hapus'` -> `409`.
   - Callback dengan akun Google *berbeda* (`sub` lain) -> redirect `/?google=beda`, tanpa cookie `HAPUS`.
   - Cookie `TIKET` atau `ALUR` yang disalin ke `__Host-cashlog-hapus` ditolak (`403`).
   - Cookie `HAPUS` kedaluwarsa (>5 menit) atau dipakai dengan sesi/`sid` lain ditolak (`403`).
   - Sesi yang sudah `logout` sebelum callback kembali -> redirect `/?google=gagal`.
3. **Kegagalan di tengah jalan & retry**:
   - `POST /api/google { mode: 'hapus' }` yang gagal `503` di tengah Fase 2 **tidak menghapus cookie `HAPUS`**, sehingga panggilan ulang `mode: 'hapus'` langsung menuntaskan penghapusan (`200`).
4. **Status `GET /api/google` saat OAuth nonaktif**:
   - Tanpa Bearer tetap `{ enabled: false }`; dengan Bearer mengembalikan `{ enabled: false, terhubung, sandi }`.

### 8.3 Tes Frontend & Antrean Offline ([test/app.test.mjs](test/app.test.mjs))
1. **Alur akun berpassword di menu Dompet**:
   - Klik `#hapusAkun` -> dialog meminta password -> password salah menampilkan pesan error tanpa menutup dialog/keluar -> password benar mengirim `POST /api/auth { mode: 'delete', password }` -> keluar ke layar login dengan pesan konfirmasi.
2. **Alur akun khusus Google**:
   - Klik `#hapusAkun` -> dialog tanpa input password -> klik lanjut mengirim `POST /api/google { mode: 'mulai', aksi: 'hapus' }` dan redirect ke Google.
   - Membuka `/?google=hapus` saat masih login: membersihkan URL, **tidak** mengirim antrean offline (`POST /api/data`) sebelum user memutuskan, membuka dialog konfirmasi akhir; klik `Hapus permanen` memanggil `POST /api/google { mode: 'hapus' }` lalu membersihkan sesi.
   - Membuka `/?google=hapus` lalu klik `Batal`: menutup dialog dan melanjutkan `pull()` normal.
   - Membuka `/?google=beda`: menampilkan toast error yang sesuai.
3. **Antrean offline, pembersihan lokal, & lintas tab**:
   - Catat transaksi saat offline -> buka dialog hapus -> menampilkan peringatan jumlah perubahan tertunda -> setelah online & hapus akun berhasil, seluruh `bukuUang.op.<u >:*`, `bukuUang.foto.<u>:*`, `bukuUang.antre.<u>`, `bukuUang.v1.<u>`, `bukuUang.token`, `bukuUang.me`, dan antrean di memori (`mem`) bersih total.
   - Daftar/masuk ulang dengan username yang sama tidak pernah mengirim antrean lama.
   - Dua tab terbuka untuk akun yang sama: saat tab A selesai menghapus akun, tab B menerima event `storage` (`bukuUang.terhapus`), membersihkan memori, dan keluar ke layar login.
   - Perangkat lain dengan antrean offline bertanda `account` lama yang kemudian dimasuki akun baru dengan username sama (`account` berbeda): antrean milik `account` lama dibuang dan tidak dikirim ke akun baru.
4. **Retry saat `503` & kompatibilitas cache**:
   - Jika server membalas `503` saat hapus akun, dialog tetap terbuka dengan pesan error dan tombol bisa ditekan ulang.
   - `app.js` baru tetap berjalan tanpa error ketika `#hapusAkun` belum ada di `index.html` lama.

### 8.4 Tes Service Worker & Halaman Publik (`test/sw.test.mjs`)
1. **Navigasi `/hapus-akun.html` dengan Service Worker aktif**:
   - Simulasikan lingkungan Service Worker (mock `caches`, `fetch`, `clients`, `location`) dan jalankan [sw.js](sw.js).
   - Verifikasi event `install` menyimpan `'/'` dan `'/hapus-akun.html'` ke cache `C`.
   - Fetch `mode: 'navigate'` ke `/hapus-akun.html` saat online: mengembalikan isi `hapus-akun.html` dan **tidak** menimpa entri cache `'/'`.
   - Fetch `mode: 'navigate'` ke `/hapus-akun.html` saat offline/jaringan lambat: mengembalikan cache `hapus-akun.html` (bukan `index.html`).
   - Fetch `mode: 'navigate'` ke `/hapus-akun` (tanpa `.html`) atau path publik lain: langsung ke jaringan, tidak fallback ke `'/'`, tidak menimpa cache `'/'`.
   - Fetch `mode: 'navigate'` ke `/` dan `/?catat=1` saat offline: tetap mengembalikan cache `'/'` (`index.html`).
   - Fetch `/api/*` dan `/.well-known/assetlinks.json`: tidak diintersep Service Worker.
2. **Validasi statis `hapus-akun.html`**:
   - File ada, valid HTML, tidak mengandung `noindex`, mencantumkan nama **Cashlog**, langkah hapus dari menu **Dompet**, rincian data yang dihapus (data, cadangan, foto, tautan Google, sesi), serta tautan ke `/`.

---

## 9. Urutan Eksekusi Implementasi

1. **Backend inti ([api/_lib.js](api/_lib.js))**: tombstone `deleting`, `verifyPassword`, `guardDelete`, `deleteAccount`/`purgeDeletingAccount`, pemulihan tombstone usang di `createUser`/`claimGoogle`, serta pre/post-check pada `changeData`.
2. **Endpoint API ([api/auth.js](api/auth.js), [api/google.js](api/google.js), [api/data.js](api/data.js), [api/media.js](api/media.js))**: mode hapus password, alur re-auth Google, dan post-write guard pada data & media.
3. **Tes backend ([test/api.test.mjs](test/api.test.mjs), [test/google.test.mjs](test/google.test.mjs))**: verifikasi seluruh skenario concurrency, partial failure, dan re-registration sebelum menyentuh UI.
4. **Frontend ([index.html](index.html), [app.js](app.js))**: UI menu Dompet, dialog konfirmasi async, alur `?google=hapus`, manajemen antrean offline, pembersihan lokal, dan isolasi `account`.
5. **Halaman publik & Service Worker (`hapus-akun.html`, [sw.js](sw.js))**: buat halaman publik syarat Google Play dan perbaiki bug routing cache di SW.
6. **Tes frontend, SW, & dokumentasi ([test/bantu/aplikasi.mjs](test/bantu/aplikasi.mjs), [test/app.test.mjs](test/app.test.mjs), `test/sw.test.mjs`, [README.md](README.md))**: jalankan seluruh suite tes hingga seluruhnya hijau.
