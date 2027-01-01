# Rencana: pengingat jatuh tempo

## 1. Susunan file
- `package.json`: tambah dependensi `web-push`.
- `vercel.json` (baru): cron `0 0 * * *` (07.00 WIB) ke `/api/ingat`.
- `api/_lib.js`: derivasi VAPID dari `KEY()`, validasi endpoint, CRUD & pembersihan `bukuuang/push/<u>/<hash>.json`, hitung tagihan jatuh tempo, tambah `push` di `purgeDeletingAccount`.
- `api/ingat.js` (baru): `GET` (cron berjaga `CRON_SECRET` atau Bearer -> `{kunci}`) dan `POST` (`pasang`, `lepas`, `contoh`).
- `sw.js`: naikkan versi cache (`cashlog-2027-27`), handler `push` dan `notificationclick` ke `/?buka=hut`.
- `index.html`: kartu `#iKartu` ("Pengingat") di `#v-akun` (`#iStatus`, `#ingatB`, `#ingatUji`).
- `app.js`: shim elemen baru, buka `/?buka=hut`, kelola langganan & kartu Pengingat, sinkron saat ganti password/keluar/ganti akun.
- `android/app/src/main/AndroidManifest.xml` & `android/app/build.gradle`: izin `POST_NOTIFICATIONS`, `DelegationService`, naikkan `versionCode` saat rilis.
- `test/`: tambah `test/ingat.test.mjs` dan `test/app-ingat.test.mjs`; perluas `test/bantu/aplikasi.mjs`, `test/sw.test.mjs`, `test/android.test.mjs`.

## 2. Langkah per bagian

### Server (`package.json`, `vercel.json`, `api/_lib.js`, `api/ingat.js`) — Claude Code
- **VAPID dari kunci sesi**: di `api/_lib.js`, turunkan private key P-256 (32 byte valid) secara deterministik via HMAC-SHA256 atas `KEY()` + label khusus, hitung public key (65 byte) dengan `createECDH('prime256v1')`, ubah ke base64url; set subject dari `VAPID_SUBJECT` atau asal aplikasi.
- **Validasi & penyimpanan langganan**:
  - Wajib `https:`, tanpa kredensial/port kustom, host cocok layanan push dikenal (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`); validasi `keys.p256dh` & `keys.auth` base64url.
  - Simpan ke `bukuuang/push/<u>/<hash>.json` (`hash` = SHA-256 endpoint) berisi `{ endpoint, keys, zona, sid, account, v, exp, terakhir }`.
  - Masukkan `'push'` ke loop `purgeDeletingAccount` agar ikut terhapus saat akun dihapus permanen.
- **Kontrak `/api/ingat`**:
  - `GET` + `Authorization: Bearer <CRON_SECRET>` (`timingSafeEqual`, aktif hanya jika env ada): jalankan cron.
  - `GET` + Bearer sesi (`guard`): kembalikan `{ kunci }` (public key VAPID).
  - `POST` (`guard`, `401` bila sesi habis):
    - `{ mode:"pasang", sub:{endpoint,keys:{p256dh,auth}}, zona }`: validasi `sub` & `zona` IANA (fallback `Asia/Jakarta`), simpan terikat `sid, account, v, exp` -> `{ ok:true }`.
    - `{ mode:"lepas", endpoint }`: validasi endpoint, hapus `<hash>.json` milik user -> `{ ok:true }`.
    - `{ mode:"contoh", endpoint }`: cek blob langganan ada (`404` bila tidak ada), batasi via `allowAttempts` (`429` bila terlalu sering), kirim push `{ jumlah:0, contoh:true }`; hapus blob jika `web-push` membalas `404`/`410` -> `{ ok:true }`.
- **Cron harian (`0 0 * * *` UTC = 07.00 WIB)**:
  - Daftar semua blob di `bukuuang/push/` dikelompokkan per `u`; baca user & data sekali per akun.
  - Hapus blob bila `!isLive(user, sub)` (sesi dicabut, `v` naik, `exp` lewat, atau akun dihapus).
  - Hitung `hariIni` & `besok` berdasarkan `sub.zona`; lewati bila `sub.terakhir === hariIni` (maks. 1x/hari per perangkat).
  - Hitung hutang arah kosong/`"aku"` yang masih bersisa (`!d.lunas` dan `jml > luar + sum(tx.hut===id)`) dengan `d.tgl` valid dan `d.tgl <= besok` (lewat, hari ini, atau besok).
  - Bila `jumlah > 0`: kirim `{ jumlah }` (tanpa nama dan nominal), catat `terakhir = hariIni`; bila `web-push` gagal `404`/`410`, hapus blob.

### Service Worker (`sw.js`)
- Naikkan `C` ke `'cashlog-2027-27'`.
- Event `push`: parse payload aman; tampilkan notifikasi hanya berisi jumlah tagihan (mis. `"Ada N tagihan mendekati atau lewat jatuh tempo"`, atau pesan contoh bila `contoh:true`), tanpa nama/nominal; `icon:'/icon-180.png'`, `tag:'cashlog-ingat'`, `data:{ url:'/?buka=hut' }`.
- Event `notificationclick`: tutup notifikasi; jika ada jendela Cashlog terbuka, fokuskan lalu `postMessage({ buka:'hut' })` (atau `navigate('/?buka=hut')`); jika tidak ada, buka `clients.openWindow('/?buka=hut')`.

### Tampilan (`index.html`, `app.js`)
- `index.html`: tambah kartu `#iKartu` (`hidden` default) di `#v-akun` berisi judul **Pengingat**, `#iStatus`, tombol `#ingatB`, dan `#ingatUji` (`hidden` saat mati).
- `app.js`:
  - Tambah `iKartu`, `iStatus`, `ingatB`, `ingatUji` ke shim elemen tersembunyi untuk `index.html` lama dari cache.
  - Baca `?buka=hut` saat mulai (bersihkan query dengan `replaceState`) dan pesan SW `{ buka:'hut' }` -> set `hutV='aku'; go('hut')` (tetap tertutup layar PIN bila kunci aplikasi aktif).
  - Simpan metadata lokal `bukuUang.ingat` (`{ u, endpoint, kunci }`); saat `masuk()`/render Dompet, cek `pushManager.getSubscription()` dan perbarui kartu Pengingat.
  - Nyalakan: `Notification.requestPermission()`, ambil `GET /api/ingat` (`{ kunci }`), `subscribe({ userVisibleOnly:true, applicationServerKey })`, kirim `POST /api/ingat { mode:'pasang', sub, zona }`.
  - Matikan: kirim `POST /api/ingat { mode:'lepas', endpoint }`, panggil `sub.unsubscribe()`, hapus `bukuUang.ingat`.
  - Kirim contoh: `POST /api/ingat { mode:'contoh', endpoint }`; tangani `404` (minta nyalakan ulang) & `429` (tampilkan pesan tunggu).
  - Saat ganti password (`mode:'ganti'`) sukses: bila pengingat aktif di perangkat ini, panggil `mode:'pasang'` ulang dengan token baru agar `v` ikut naik.

### Android (`android/`)
- `AndroidManifest.xml`: tambah `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />` dan `<service android:name="com.google.androidbrowserhelper.trusted.DelegationService" android:exported="true">` dengan intent-filter `android.support.customtabs.trusted.TRUSTED_WEB_ACTIVITY_SERVICE`.
- `android/app/build.gradle`: naikkan `versionCode` saat rilis APK baru.

## 3. Kasus tepi
- **Izin ditolak**: saat `Notification.permission === 'denied'`, tampilkan status & panduan mengaktifkan izin notifikasi di setelan browser/HP tanpa gagal diam-diam.
- **iPhone belum dipasang ke layar utama**: deteksi iOS non-standalone (`!matchMedia('(display-mode: standalone)').matches && !navigator.standalone`) atau tanpa `PushManager`; tampilkan panduan "Tambah ke Layar Utama" lewat Safari dan sembunyikan tombol aktifkan.
- **Kunci berubah**: bila `SESSION_SECRET` berubah, kunci VAPID dari `GET /api/ingat` beda dari `sub.options.applicationServerKey`/`bukuUang.ingat.kunci` -> `unsubscribe()` dulu lalu `subscribe()` ulang dan kirim `pasang`. Bila password berubah (`v` naik), perangkat ini kirim `pasang` ulang; perangkat lain otomatis dihentikan & dihapus saat cron.
- **Keluar akun**: `keluar()` mengirim `POST /api/ingat { mode:'lepas' }` (`keepalive:true`) sebelum logout dan `sub.unsubscribe()` lokal; bila offline atau keluar karena `401`, sesi sudah mati sehingga cron tidak mengirim dan menghapus langganannya.
- **Dua akun di satu HP**: satu origin hanya punya satu `PushSubscription`. Cek `bukuUang.ingat.u === sesi.u`: bagi akun B, kartu tampil nonaktif walau browser masih memegang `sub` lama milik A. Saat B menyalakan, `unsubscribe()` langganan lama dulu (agar endpoint lama mati/410 di sisi A bila A logout offline) lalu `subscribe()` baru dan `pasang` untuk B.
- **`index.html` lama dari cache**: shim di `app.js` menyediakan elemen pengganti tersembunyi untuk `#iKartu/#iStatus/#ingatB/#ingatUji` agar `app.js` baru tidak crash, sementara `sw.js` (`cashlog-2027-27`) memperbarui cache `index.html`.

## 4. Daftar tes
- **Server (`test/ingat.test.mjs`)**:
  1. Derivasi VAPID deterministik & valid; `GET /api/ingat` Bearer -> `{ kunci }`, tanpa/salah token -> `401`.
  2. `pasang` simpan di `bukuuang/push/<u>/<hash>.json` terikat `{ sid, account, v, exp }`; tolak endpoint asing/non-HTTPS/keys cacat (`400`); `lepas` hapus blob.
  3. `contoh`: kirim payload tanpa nama/nominal; `404` bila langganan tak ada; `429` bila terlalu sering; hapus blob pada respons push `404`/`410`.
  4. Cron: tolak tanpa/salah `CRON_SECRET`; hanya hutang arah `"aku"`, `sisa > 0`, jatuh tempo lewat/hari ini/besok (sesuai `zona`); isi notifikasi hanya jumlah; maks. 1x/hari per perangkat; hapus blob saat sesi mati/`v` lama/`exp` lewat atau `404`/`410`.
  5. `deleteAccount` ikut menghapus seluruh `bukuuang/push/<u>/*`.
- **Service Worker (`test/sw.test.mjs`)**:
  6. Event `push` menampilkan jumlah tagihan tanpa nama/nominal; `notificationclick` memfokuskan atau membuka `/?buka=hut`.
- **Tampilan (`test/app-ingat.test.mjs` & `test/bantu/aplikasi.mjs`)**:
  7. Alur pasang, kirim contoh (`200`/`404`/`429`), dan matikan; `/?buka=hut` & pesan SW membuka tab Hutang (`hutV='aku'`).
  8. Kasus tepi: izin ditolak, iPhone non-standalone, kunci VAPID berubah & ganti password, keluar akun (`lepas` + `unsubscribe`), dua akun di satu HP, dan `index.html` lama tanpa `#iKartu`.
- **Android (`test/android.test.mjs`)**:
  9. `AndroidManifest.xml` memuat `POST_NOTIFICATIONS` dan `DelegationService` dengan `TRUSTED_WEB_ACTIVITY_SERVICE`.

## 5. Keputusan Claude Code yang mengalahkan bagian di atas
- Isi push adalah `{ isi: "Ada 2 tagihan jatuh tempo besok" }`. Teks disusun server; service worker hanya menampilkannya (cadangan: "Ada tagihan yang perlu dicek").
- Penanda lokal per akun: `bukuUang.ingat.<u>` = `true`. Tetap ada setelah keluar, dihapus bila pengingat dimatikan atau akun dihapus.
- Setiap aplikasi dibuka atau akun masuk, bila penanda ada dan izin `granted`, langganan dikirim ulang dengan `pasang` (sesi, `v`, dan `exp` ikut diperbarui). Ini juga mengurus ganti password dan kunci yang berubah.
- `signOut` melepas langganan di perangkat (`unsubscribe`) tanpa memanggil server; server membuangnya sendiri karena sesi sudah mati. Semua operasi langganan di klien berjalan berurutan lewat satu antrean promise.
- Sudah lewat jatuh tempo saja: diingatkan di hari ke-1, ke-3, lalu tiap 7 hari, supaya tidak mengganggu setiap hari.
- Paling banyak 10 perangkat per akun.
