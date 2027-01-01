# Rencana: ganti dan lupa password

## Koreksi (mengalahkan isi rencana di bawah)
1. `changeData`, `restoreBackup`, dan unggah foto **tidak boleh** menghapus file hanya karena sesinya dicabut atau `v` naik. File yang baru ditulis dibuang hanya kalau akunnya sendiri sudah hilang, `deleting`, atau diganti akun lain. Kalau tidak, ganti password (atau logout) saat perangkat lain menyimpan akan menghapus seluruh data akun.
2. Kode punya 100 bit acak, jadi cukup SHA-256 dengan awalan sendiri. Scrypt tidak perlu.
3. `createUser` tetap mengembalikan user. Hash kode diberikan sebagai argumen.
4. `mode: "pulih"` memakai batas per IP yang terpisah dari login, tanpa batas per username, supaya orang lain tidak bisa mengunci pemiliknya.
5. Kalau jawaban server hilang di jalan, pengguna bisa tidak sempat melihat kodenya. Karena itu kartu Keamanan menampilkan tanggal kode dibuat dan menawarkan kode baru.

Pembagian: rencana dan tampilan (`index.html`, `app.js`, `test/bantu/aplikasi.mjs`) oleh Antigravity; server, tes, dan pemeriksaan oleh Claude Code; review oleh Codex.

---

## 1. Langkah per file

### [api/_lib.js](api/_lib.js)
- **Kode pemulihan**: tambah generator 20 karakter Crockford base32 (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`, 100 bit dari `randomBytes(13)` tanpa bias), formatter `XXXXX-XXXXX-XXXXX-XXXXX`, dan normalisasi input (uppercase, buang spasi/`-`, ubah `O→0`, `I`/`L→1`, cek 20 karakter valid).
- **Hashing terpisah domain**: `hashKode(kode, salt)` memakai `scryptSync(kodeNormal, salt + ':pulih', 32)` agar tidak bisa tertukar dengan hash password; `verifyRecoveryCode(user, kode)` selalu menjalankan `scryptSync` (pakai salt dummy jika user/kode tidak ada) lalu `timingSafeEqual`.
- **Versi sesi `v`**:
  - `makeToken(u, user, sid)`: sertakan `v: user.v || 0` di payload.
  - `readToken(t)`: terima `p.v === undefined` (jadi `0`) atau integer aman `>= 0`.
  - `isDeleteSession`: tambah syarat `(user.v || 0) === (v || 0)` (otomatis berlaku untuk `isLive`, `guard`, `changeData`, `revokeSession`, `deleteAccount`, dan OAuth Google).
- **Mutasi user atomik**:
  - `createUser`: bila `password !== null`, buat kode awal dan simpan `pulih: { hash, at }`, kembalikan `{ user, kode }` (plaintext `kode` tidak pernah ditulis ke blob).
  - Tambah helper berbasis `changeUser` (ETag retry):
    - `changePassword(session, oldPw, newPw)`: di dalam callback cek ulang `isLive(d, session)`, `d.hash`, dan `verifyPassword(d, oldPw)`; ganti `hash`, naikkan `v = (d.v || 0) + 1`, hapus `revoked`, kembalikan user terbaru.
    - `rotateRecoveryCode(session, password)`: cek ulang `isLive`, `d.hash`, `verifyPassword`; ganti `pulih: { hash, at }`, kembalikan `kode` terformat.
    - `recoverPassword(username, kode, newPw)`: baca user, verifikasi `verifyRecoveryCode`, lalu dalam `changeUser` cek ulang `!d.deleting && d.pulih?.hash === expectedHash`; ganti `hash`, naikkan `v`, hapus `revoked`, simpan `pulih` baru; kembalikan `{ user, kode }`.

### [api/auth.js](api/auth.js)
- **`mode: "signup"`**: sesuaikan dengan hasil `{ user, kode }` dari `createUser`; jawab `{ token, username, name, kode }`.
- **`mode: "ganti"`** (`{ password, baru }` + Bearer): `guard` → tolak `409` jika `!session.user.hash` → validasi `baru` (8–128 karakter) → `allowAttempts(res, limits(session.u))` → `changePassword`; jika password salah `sleep(800)` + `403`; jika sukses `refundAttempt` dan jawab `{ token: makeToken(session.u, userBaru), username: session.u, name: userBaru.name }`.
- **`mode: "kode"`** (`{ password }` + Bearer): `guard` → tolak `409` jika `!session.user.hash` → `allowAttempts(res, limits(session.u))` → `rotateRecoveryCode`; salah password `sleep(800)` + `403`; sukses `refundAttempt` dan jawab `{ kode }`.
- **`mode: "pulih"`** (`{ username, kode, baru }`, tanpa Bearer): validasi `USERNAME` & panjang `baru` (8–128) → `allowAttempts(res, [['pulih:' + ip, 10, 15 * MENIT]])` → panggil `recoverPassword`.
  - Salah username, akun tanpa `pulih`/khusus Google, format kode salah, atau kode tak cocok: semua menjalankan scrypt dummy + `sleep(800)` + `401 { error: 'Username atau kode pemulihan salah' }`.
  - Bila kode cocok tapi `user.deleting`: `refundAttempt`, `resumeDeletingAccount`, jawab `410 ACCOUNT_DELETED`.
  - Bila sukses: `refundAttempt`, jawab `{ token, username, name: user.name, kode }`.

### [api/google.js](api/google.js)
- **`GET /api/google`** dengan Bearer: tambah field `pulih: s.user.pulih?.at || 0`.
- **`mode: "mulai"` & `kembali`**: simpan `v: s.v || 0` di `sesi` cookie `ALUR` dan cookie `HAPUS` (cek `tiket.v === (s.v || 0)` di `mode: "hapus"`), agar alur OAuth yang dimulai sebelum ganti/pulih password ikut gugur.
- **`mode: "daftar"`**: sesuaikan pemanggilan `createUser` bila return-nya menjadi `{ user }` (tanpa `pulih`).

### [index.html](index.html)
- **Menu Dompet (`#v-akun`)**: tambah kartu `#kKartu` (`hidden` default) berisi judul **Keamanan**, teks status `#kStatus`, tombol `#gantiPw` (**Ganti password**), dan `#buatKode` (**Buat kode pemulihan**).
- **Layar masuk (`#lockF`)**: tambah tombol/tautan **Lupa password?** (`#lupaBtn`, tampil di mode `login`) dan blok `#kodeBox` (`hidden`, berisi input `#lKode` dengan `autocapitalize="characters"`, `autocorrect="off"`, `spellcheck="false"`).
- **Gaya dialog kode**: tambah kelas ringkas untuk kotak kode monospace yang mudah diseleksi (`user-select: all`) dan tombol **Salin**.

### [app.js](app.js)
- **Kompatibilitas cache**: daftarkan `kKartu`, `kStatus`, `gantiPw`, `buatKode`, `kodeBox`, `lKode`, `lupaBtn` ke shim elemen tersembunyi di baris 29.
- **Kartu Keamanan**: simpan `pulihAt` dari `muatGoogle()`; tambah `setKartuKeamanan(r)` yang menyembunyikan `#kKartu` saat `!r?.sandi` (termasuk akun khusus Google & saat `signOut`), menampilkan tanggal kode dibuat (atau "Belum ada kode pemulihan"), dan menyesuaikan label `#buatKode`.
- **Dialog kode (`tampilKode(kode, judul)`)**: tampilkan kode `XXXXX-XXXXX-XXXXX-XXXXX`, peringatan hanya tampil sekali, tombol **Salin** (`salin(kode)`), dan tombol **Sudah disimpan** untuk menutup.
- **Aksi Dompet**:
  - `#gantiPw`: `dlg()` (password lama, baru, ulangi) → jalankan lewat `s.chain` + `kunciSinkron(s, ...)` → `POST /api/auth { mode:'ganti', password, baru }` → simpan `TOKEN` baru ke memori & `localStorage` (`bukuUang.token`, `bukuUang.baru`) → tutup dialog, toast, panggil `flush()`.
  - `#buatKode`: `dlg()` minta password (peringatan mengganti kode lama bila `pulihAt > 0`) → `POST /api/auth { mode:'kode', password }` → perbarui `pulihAt` & `setKartuKeamanan` → `tampilKode(r.kode)`.
- **Layar masuk**:
  - `setMode('pulih')`: sembunyikan `#lseg`, `#nameBox`, `#gMasuk`, `#lupaBtn`; tampilkan `#kodeBox`, `#passBox` (label "Password baru", `autocomplete="new-password"`), `#pass2Box`; `#lswitch` kembali ke `login`.
  - Submit `signup`: setelah `terimaMasuk(j, true)`, buka `tampilKode(j.kode)` bila `j.kode` ada.
  - Submit `pulih`: kirim `{ mode:'pulih', username, kode, baru }` → `terimaMasuk(j, false)` → buka `tampilKode(j.kode)`.

### [test/bantu/aplikasi.mjs](test/bantu/aplikasi.mjs)
- Perluas `Server`: dukung `pulih` di `GET /api/google`, `kode` di `signup`, `mode: 'ganti' | 'kode' | 'pulih'`, pencabutan token lama saat `v` naik, serta mock `navigator.clipboard.writeText` di `buka()`.

## 2. Kasus tepi

- **Permintaan bersamaan**:
  - *Dua `pulih` paralel dengan kode sama*: `changeUser` memeriksa ETag (`ifMatch`) dan mencocokkan `d.pulih?.hash === expectedHash`; hanya yang pertama berhasil, yang kedua gagal `401` sehingga kode tetap sekali pakai.
  - *`ganti`/`kode` paralel dengan `ganti`/`delete`/`logout`*: `changeUser` memverifikasi ulang `isLive` dan `verifyPassword` di setiap retry ETag.
  - *`ganti` paralel dengan sync `/api/data` atau refresh token 7 hari (`GET /api/auth`)*: di server `changeData` membatalkan write jika `v` sudah naik (`AUTH_DEAD` → `discardWrite`); di klien `ganti` diserialkan lewat `s.chain` + `kunciSinkron`, dan refresh token 7 hari hanya menimpa `TOKEN` jika `TOKEN === tokenSaatRequest`.
  - *OAuth Google paralel dengan `ganti`/`pulih`*: karena `sesi` di cookie menyimpan `v`, callback OAuth setelah `v` naik ditolak.
- **Tab lain**:
  - Saat tab A `ganti` password, `localStorage` `bukuUang.token` diperbarui. Listener `storage` di tab B mendeteksi `e.key === 'bukuUang.token'` untuk `ME.username` yang sama dan langsung memperbarui `TOKEN` di memori (tanpa `signOut`).
  - Bila request dari tab B terlanjur berangkat dengan token lama dan menerima `401`, `api()` mengecek apakah `localStorage.getItem('bukuUang.token')` milik `s.u` sudah berbeda dari token yang dikirim; jika ya, adopsi token baru dan lempar error sementara (bukan `signOut`) agar `flush()`/`pull()` mengulang dengan token baru.
  - Jika tab A `pulih` ke akun berbeda, `signOut` di tab B tetap aman karena hanya menghapus `localStorage` jika `simpan === TOKEN`.
- **Catatan offline yang belum terkirim**:
  - *Saat `ganti` offline*: permintaan gagal dengan pesan butuh internet; `TOKEN` dan antrean `bukuUang.op.<u:*` tidak tersentuh. Saat online & sukses, `TOKEN` diganti di tempat lalu `flush()` segera mengirim antrean.
  - *Sesi dicabut perangkat lain (`401`)*: `signOut` tetap mempertahankan antrean di `localStorage` (dan `mem` jika storage penuh); saat pengguna masuk lagi (via `login` atau `pulih`), `masuk()` → `tampilAntre()` → `pull()` mengirim seluruh antrean dengan token baru.

## 3. Daftar tes

- **Backend (`api/_lib.js`, `api/auth.js`, `api/google.js`)**:
  1. Generator kode 20 char Crockford (format `XXXXX-XXXXX-XXXXX-XXXXX`), normalisasi (`-`, spasi, lowercase, `O/I/L`), hash terpisah domain dari password.
  2. Kompatibilitas token/user lama tanpa `v` (`v = 0`); kenaikan `v` pada `ganti` dan `pulih` langsung menolak token lama di `guard`, `guardDelete`, `changeData`, dan callback `api/google`.
  3. `signup` mengembalikan `kode` & menyimpan `pulih:{hash,at}` (tanpa plaintext di blob); `GET /api/google` mengembalikan `pulih` (timestamp atau `0`).
  4. `ganti`: sukses mengembalikan token baru dan mencabut sesi lain; gagal `403` saat password lama salah, `400` saat `baru < 8`, `409` untuk akun khusus Google, `429` saat melewati batas percobaan.
  5. `kode`: sukses mengganti kode (kode lama tidak lagi berlaku) tanpa mencabut sesi; `403` password salah; `409` akun khusus Google.
  6. `pulih`: sukses mengganti password + menaikkan `v` + menghasilkan kode baru; kode lama gagal dipakai ulang; dua `pulih` paralel dengan kode sama hanya satu yang sukses; akun `deleting` menjawab `410`; username tak ada / akun tanpa kode / akun Google / kode salah semuanya menjawab `401` dengan pesan identik; batas percobaan per IP menjawab `429` + `Retry-After`.
- **Klien & integrasi (`aplikasi.mjs`)**:
  7. Kartu Keamanan tampil untuk akun berpassword (dengan status waktu kode) dan tersembunyi untuk akun khusus Google serta setelah logout.
  8. Dialog kode muncul setelah `signup`, `buatKode`, dan `pulih`; tombol **Salin** menyalin kode ke clipboard.
  9. Alur Ganti password & Buat kode di menu Dompet (sukses, validasi konfirmasi tidak sama, password salah, offline).
  10. Alur Lupa password di layar masuk (pindah mode, submit sukses masuk + tampil kode baru, error tampil di `#lockMsg`).
  11. Multi-tab: tab A ganti password → tab B ikut memperbarui `TOKEN` tanpa keluar, termasuk saat request tab B yang sedang berjalan kena `401` terlambat.
  12. Catatan offline: antrean tetap aman dan terkirim setelah `ganti`, setelah sesi dicabut lalu `login`/`pulih`, dan tidak hilang saat `localStorage` penuh (`mem`).
