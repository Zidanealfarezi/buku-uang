# Cashlog

Pencatat uang pribadi berbentuk web app, dioptimalkan untuk iPhone, di-hosting di Vercel.

## Fitur
- Catat uang keluar, masuk, dan pindah saldo; semua catatan bisa diubah, dihapus, dan dibatalkan
- Catat cepat lewat satu kalimat di form catat ("nasi padang 15rb dana kemarin", "topup dana 50rb dari bca"); dibaca di HP, kategori ditebak dari catatan sebelumnya
- Tombol pasang aplikasi di Android dan komputer, serta petunjuk langkah untuk iPhone
- Pengingat jatuh tempo lewat notifikasi: sekali sehari sekitar jam 7 pagi WIB, hanya menyebut jumlah tagihan
- Kunci aplikasi per perangkat dengan PIN 6 angka, ditambah sidik jari atau Face ID kalau didukung (data di HP tidak dienkripsi)
- Bagi tagihan dari catatan pengeluaran: bagian teman menjadi piutang, laporan hanya menghitung bagian sendiri, dan tagihannya bisa disalin untuk dikirim
- Foto struk atau layar Shopee langsung tersimpan (beberapa foto sekaligus): jumlah, tanggal, akun, nomor pesanan, dan resi terbaca di HP dengan Tesseract.js; `ANTHROPIC_API_KEY` opsional untuk hasil lebih akurat
- Kode transaksi tampil di catatan, bisa disalin dan dicari; kode yang sama tidak tercatat dua kali
- Offline: catatan antre di HP dan terkirim saat online
- Transaksi rutin, hutang dan piutang (cicilan, bayar sebagian), kategori sendiri, batas belanja, cocokkan saldo
- Paket COD: tanggal pesan, perkiraan tiba, tanggal sampai, dan siapa yang bayar; kalau dibayar orang lain otomatis jadi hutang
- Laporan bulanan dan tahunan, unduh Excel; pengeluaran dan tiap kategori dibandingkan dengan periode sebelumnya sampai tanggal yang sama
- Peringatan di Beranda dan saat mencatat kalau batas belanja sudah terpakai 80% atau lebih
- Pulihkan cadangan harian dari menu Dompet; pemulihan terakhir bisa dibatalkan
- Sisa aman per hari di Beranda: uang siap pakai dikurangi tagihan rutin dan hutang sebelum pemasukan berikutnya
- Ganti password dari menu Dompet dan lupa password dengan kode pemulihan
- Target tabungan: kemajuan mengikuti saldo satu dompet, dengan perkiraan tercapai; dompet itu tidak dihitung di sisa aman per hari
- Hapus akun permanen dari menu Dompet
- Mode terang dan gelap mengikuti perangkat

## Arsitektur
- `index.html` — tampilan, `app.js` — logika, `struk.js` — pembaca teks struk, `sw.js` — buka tanpa internet
- `api/data.js` — baca/tulis data (GET, POST ops)
- `api/auth.js` — daftar & masuk (password di-hash scrypt, sesi token HMAC 60 hari)
- `api/google.js` — masuk dengan Google (opsional)
- `api/cadangan.js` — daftar dan pemulihan cadangan (`pulih.json` menyimpan keadaan sebelum pemulihan terakhir)
- `api/scan.js` — baca foto struk lewat Claude API (opsional)
- `api/media.js` — simpan & tampilkan foto lampiran (private, per akun)
- Database: **Vercel Blob (private)** — `bukuuang/users/<username>.json` dan `bukuuang/data/<username>.json`; cadangan harian 7 hari terakhir di `bukuuang/backup/<username>/<0-6>.json`

## Environment variables (Vercel)
| Nama | Wajib | Keterangan |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | ya | otomatis saat Blob store dihubungkan ke project |
| `INITIAL_DATA` | tidak | JSON data awal untuk akun pertama yang didaftarkan |
| `ALLOW_SIGNUP` | tidak | isi `0` untuk menutup pendaftaran akun baru |
| `SESSION_SECRET` | tidak | kunci tanda tangan sesi (default diturunkan dari token Blob) |
| `CRON_SECRET` | untuk pengingat | penjaga jadwal harian `/api/ingat`, minimal 16 karakter acak. Tanpa ini pengingat harian tidak terkirim |
| `DEEPSEEK_API_KEY` | tidak | baca foto dengan DeepSeek langsung (saldo dari platform.deepseek.com) |
| `GEMINI_API_KEY` | tidak | baca foto dengan Gemini, gratis dari aistudio.google.com |
| `AI_GATEWAY` | tidak | isi `1` untuk memakai Vercel AI Gateway (butuh kartu di Vercel) |
| `ANTHROPIC_API_KEY` | tidak | baca foto lewat Claude API; tanpa ini dipakai Vercel AI Gateway, lalu pembaca di HP |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | tidak | tombol Masuk dengan Google; keduanya harus terisi |
| `SCAN_MODEL` | tidak | model pembaca foto |

## Ganti dan lupa password
Ganti password dari kartu **Keamanan** di menu Dompet. Semua perangkat lain keluar, perangkat ini tetap masuk.

Kode pemulihan (20 karakter acak) tampil sekali saat mendaftar. Akun lama membuatnya dari kartu **Keamanan**. Di layar masuk, **Lupa password?** meminta username, kode, dan password baru, lalu memberi kode baru karena setiap kode hanya berlaku sekali. Server hanya menyimpan hash kode di file akun (`pulih`). Nomor `v` di file akun naik setiap password berganti dan mengakhiri semua sesi sebelumnya.

Tanpa kode dan tanpa Google, akun hanya bisa dibuka pengelola: hapus file `bukuuang/users/<username>.json` dari Blob store (dashboard Vercel → Storage → Blob), lalu daftar ulang dengan username yang sama. Data di `bukuuang/data/<username>.json` tidak ikut terhapus.

## Login Google
1. Google Cloud Console → APIs & Services → Credentials → OAuth client ID jenis **Web application**.
2. Isi **Authorized redirect URIs** dengan `https://<domain>/api/google` (tambahkan alamat preview kalau ingin mengujinya di sana).
3. Isi `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` di Vercel, lalu deploy ulang.
4. Di OAuth consent screen, ubah status ke **In production** supaya tidak terbatas untuk pengguna uji.

Akun lama menghubungkan Google dari menu Dompet. Akun yang dibuat lewat Google tidak punya password.

## Hapus akun permanen
Masuk ke Cashlog, buka **Dompet**, lalu pilih **Hapus akun permanen**. Konfirmasi dengan password Cashlog atau, untuk akun khusus Google, lakukan konfirmasi ulang lewat Google dan pilih **Hapus permanen** saat kembali ke Cashlog. Unduh Excel dari menu Dompet terlebih dahulu jika ingin menyimpan salinan catatan.

Penghapusan mencakup profil, catatan, cadangan, foto, tautan Google, dan sesi akun di semua perangkat. Jika proses terputus, coba lagi dari dialog. Jika sesi berakhir, masuk dengan password yang benar atau akun Google yang terhubung untuk menuntaskan penghapusan.

Panduan publik tersedia di [hapus-akun.html](hapus-akun.html).

## Batas percobaan
Login gagal dibatasi 20 kali per 15 menit untuk satu alamat IP dan 50 kali per jam untuk satu username; pendaftaran 10 kali per jam dan kode pemulihan yang salah 10 kali per 15 menit untuk satu alamat IP. Hitungannya di `bukuuang/batas/` (nama file di-hash). Perangkat yang sudah masuk tidak terpengaruh.

## Sesi perangkat
Masuk menghasilkan sesi 60 hari yang dapat diperpanjang lewat `GET /api/auth`. `POST /api/auth` dengan `{ "mode": "logout" }` dan header `Authorization: Bearer <token>` mencabut sesi perangkat itu. Menghapus file akun untuk reset password mengakhiri semua sesi akun tersebut, termasuk setelah username yang sama didaftarkan ulang. Pengguna yang masih memakai token dari versi lama perlu masuk lagi sekali.

## Buka cepat di iPhone (Back Tap)
1. App Shortcuts → shortcut baru → aksi **Open URLs** → isi link Vercel dengan `/?catat=1` di belakangnya supaya form langsung terbuka.
2. Settings → Accessibility → Touch → Back Tap → Double Tap → pilih shortcut tadi.

## APK Android
Folder `android/` membungkus situs ini sebagai Trusted Web Activity: isinya selalu mengikuti situs, jadi APK hanya perlu dibuat ulang kalau ikon, nama, atau alamatnya berubah. GitHub Actions **APK Android** merakitnya dengan secret `KUNCI_P12` (base64) dan `KUNCI_PASSWORD`. Naikkan `versionCode` di setiap rilis. `.well-known/assetlinks.json` harus tayang di situs utama supaya bilah alamat tersembunyi.

## Uji
`node --test test/struk.test.mjs test/api.test.mjs test/app.test.mjs test/google.test.mjs test/android.test.mjs test/sw.test.mjs test/sandi.test.mjs test/app-sandi.test.mjs test/banding.test.mjs test/target.test.mjs test/cepat.test.mjs test/bagi.test.mjs test/kunci.test.mjs test/ingat.test.mjs test/app-ingat.test.mjs test/pasang.test.mjs`
