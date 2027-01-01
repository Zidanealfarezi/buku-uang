# Review login Google dan batas percobaan

## Penilaian Claude
| No. | Keputusan |
|---|---|
| 1 | Diperbaiki: tanpa `SESSION_SECRET` dan `BLOB_READ_WRITE_TOKEN`, server menolak menerbitkan sesi atau tiket |
| 2 | Diperbaiki: menghubungkan Google meminta password akun. Memutus tidak, karena login password tetap ada |
| 3 | Diperbaiki: klaim Google yang masih diproses tidak bisa ditimpa selama 60 detik |
| 4 | Diperbaiki: tombol Google dicegah selama ada catatan yang hanya ada di memori tab |
| 5 | Tidak diubah: tiket ada di cookie HttpOnly di browser pengguna sendiri dan berlaku 10 menit |
| 6 | Diperbaiki: masa berlaku dan pencabutan sesi diperiksa lagi saat menulis akun |
| 7 | Sebagian: penolakan karena username tidak lagi menguras jatah IP. Penguncian username maksimal 1 jam diterima supaya password tidak bisa ditebak dari banyak jaringan |
| 8 | Tidak diubah: selisihnya paling banyak satu hitungan per pergantian jendela; cadangan ETag mengikuti pola `changeData` |
| 9 | Diperbaiki: hasil Google dipakai kalau sesi lama ternyata berakhir |
| 10 | Diperbaiki: `app.js` baru tetap jalan dengan `index.html` lama |
| 11 | Diperbaiki: `state` asing tidak menghapus alur yang sah |
| 12 | Belum: file hitungan lama tidak dibersihkan otomatis (ukurannya kecil) |

---

# Jawaban Codex

Saya menemukan **12 temuan** pada `git diff main...HEAD`, termasuk empat berisiko tinggi. Saya memakai bagian **Keputusan akhir** di `RENCANA.md` sebagai acuan.

### Tinggi

1. **Tiket Google dapat dipalsukan pada deployment Blob berbasis OIDC tanpa rahasia sesi.** [api/_lib.js:136](api/_lib.js:136), [api/_lib.js:204](api/_lib.js:204), [api/google.js:84](api/google.js:84)  
   **Pemicu.** Aktifkan login Google pada deployment yang mengakses Blob lewat OIDC, dengan `SESSION_SECRET` dan `BLOB_READ_WRITE_TOKEN` sama-sama kosong. **Akibat.** Kunci penanda tangan tiket diturunkan dari konstanta publik. Tiket palsu untuk identitas Google yang sudah tertaut dapat menghasilkan sesi Cashlog dan membuka data akun. **Perbaikan.** Wajibkan `SESSION_SECRET` yang kuat dan hentikan penerbitan serta penerimaan tiket dan sesi jika rahasia itu kosong. Vercel mendukung akses Blob tanpa token statis. [Dokumentasi autentikasi Vercel Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk#authentication)

2. **Akses sementara ke sesi bisa diubah menjadi akses permanen lewat Google.** [api/google.js:69](api/google.js:69), [api/google.js:78](api/google.js:78)  
   **Pemicu.** Seseorang mendapat akses sementara ke sesi aktif akun bersandi. Sesi itu cukup untuk menautkan Google miliknya, atau memutus tautan yang ada sebelum menggantinya. **Akibat.** Orang tersebut bisa terus masuk dan membaca data keuangan setelah pemilik mencabut sesi awal. **Perbaikan.** Minta autentikasi ulang dengan kredensial yang sudah terdaftar sebelum menambah atau memutus tautan. Ikat hasil autentikasi ulang ke perubahan tersebut dan beri tahu pemilik saat tautan berubah. [Panduan OWASP untuk penautan identitas](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#secure-federated-account-linking)

3. **Dua pendaftaran Google serentak bisa membuat akun tanpa cara masuk kembali.** [api/_lib.js:226](api/_lib.js:226), [api/google.js:94](api/google.js:94)  
   **Pemicu.** Daftarkan identitas Google yang sama dari dua perangkat dengan username berbeda. Jika perangkat kedua membaca indeks setelah perangkat pertama mengklaimnya tetapi sebelum file akun pertama dibuat, klaim kedua bisa menimpa klaim pertama. Kedua pendaftaran masih bisa berhasil. **Akibat.** Akun yang kehilangan indeks tetap menerima sesi awal dan terlihat tertaut di Dompet. Setelah keluar, pemilik tak bisa masuk lagi karena akun itu juga tidak punya sandi. **Perbaikan.** Gunakan transaksi dengan batas unik untuk identitas Google, atau reservasi bersyarat yang membedakan klaim yang masih diproses dari tautan usang. Terbitkan sesi hanya setelah tautan final tersimpan.

4. **Login ulang Google bisa membuang catatan offline yang hanya ada di memori.** [app.js:56](app.js:56), [app.js:614](app.js:614), [app.js:641](app.js:641)  
   **Pemicu.** Catat transaksi saat offline dan penyimpanan lokal penuh. Setelah koneksi kembali, sinkronisasi mendapat `401`. Klik **Masuk dengan Google** dari layar login. **Akibat.** Navigasi meninggalkan tab yang memegang satu-satunya salinan antrean. Setelah login kembali, catatan itu hilang. **Perbaikan.** Saat sesi dikosongkan, pertahankan informasi pemilik antrean di memori. Sebelum navigasi Google, pastikan antrean sudah tersimpan secara persisten atau sediakan autentikasi ulang yang mempertahankan halaman asal.

### Sedang

5. **Tiket Google bisa dipakai ulang untuk membuat sesi baru.** [api/google.js:50](api/google.js:50), [api/google.js:67](api/google.js:67), [api/google.js:84](api/google.js:84)  
   **Pemicu.** Dua permintaan penyelesaian membawa tiket yang sama sebelum penghapusan cookie diterapkan, atau salinan tiket digunakan kembali dalam masa berlaku 10 menit. **Akibat.** Server menerbitkan beberapa sesi dengan ID berbeda. Keluar dari salah satunya tidak mencabut yang lain. **Perbaikan.** Beri tiket ID acak dan konsumsi secara atomik di server saat menerbitkan sesi. Pertahankan tiket selama pengguna masih memilih username.

6. **Penghubungan Google masih bisa tersimpan setelah sesi dicabut atau kedaluwarsa.** [api/google.js:71](api/google.js:71), [api/_lib.js:232](api/_lib.js:232)  
   **Pemicu.** Mulai penghubungan menjelang sesi kedaluwarsa, lalu selesaikan callback setelah kedaluwarsa. Jendela serupa terjadi jika logout selesai setelah `isLive()` tetapi sebelum penulisan akun. **Akibat.** Tautan yang bisa dipakai untuk login baru tersimpan meski sesi pemberi izin sudah berakhir. **Perbaikan.** Ikat batas waktu sesi ke izin penghubungan. Periksa ulang kedaluwarsa dan pencabutan di dalam pembaruan akun bersyarat, termasuk setiap percobaan ulang.

7. **Username bisa dikunci dari luar, dan penolakan ikut menguras kuota IP.** [api/auth.js:45](api/auth.js:45), [api/_lib.js:116](api/_lib.js:116)  
   **Pemicu.** Satu username menerima 50 percobaan gagal dari beberapa jaringan dalam satu jendela. Setelah itu, pengulangan dari jaringan bersama tetap memakai jatah IP karena IP dihitung sebelum batas username diperiksa. **Akibat.** Pemilik mendapat `429` meski sandinya benar. Pengguna lain di jaringan yang sama juga bisa ikut terblokir. **Perbaikan.** Gunakan penundaan progresif atau verifikasi tambahan untuk batas global per akun. Terapkan reservasi kedua kuota secara atomik agar penolakan di satu batas tidak mengurangi kuota lain.

8. **Pencacah batas bisa kehilangan hitungan atau mengurangi jendela yang salah.** [api/_lib.js:91](api/_lib.js:91), [api/_lib.js:113](api/_lib.js:113)  
   **Pemicu.** Jika penulisan bersyarat ditolak lalu pembacaan ulang mendapat ETag yang sama, percobaan berikutnya menulis tanpa `ifMatch`. Secara terpisah, jika login berhasil melewati pergantian jendela, pengembalian kuota dapat mengurangi hitungan jendela baru. **Akibat.** Percobaan yang sudah tercatat bisa hilang dan batas aktual menjadi lebih longgar. **Perbaikan.** Pertahankan penulisan bersyarat atau gunakan pencacah atomik. Ikat setiap pengembalian kuota ke ID reservasi dan jendela asal. [Dokumentasi penulisan bersyarat Vercel Blob](https://vercel.com/docs/vercel-blob#conditional-writes)

9. **Callback Google yang sukses bisa diabaikan karena token lama.** [app.js:617](app.js:617), [app.js:672](app.js:672)  
   **Pemicu.** Callback kembali dengan `google=masuk` ketika penyimpanan lokal masih berisi token kedaluwarsa dan profil, misalnya dari tab lain. Aplikasi menghapus penanda callback sebelum memvalidasi sesi tersimpan. **Akibat.** Permintaan `selesai` tidak dikirim. Setelah sesi lama mendapat `401`, pengguna kembali ke layar login dan harus mengulang alur Google. **Perbaikan.** Validasi sesi lama sebelum memakai keberadaannya untuk memutuskan nasib callback. Pertahankan hasil callback sampai berhasil diproses atau bisa dicoba ulang.

10. **Campuran HTML lama dan JavaScript baru membuat aplikasi gagal dimulai.** [sw.js:9](sw.js:9), [app.js:641](app.js:641)  
    **Pemicu.** Saat deploy, service worker lama menyajikan HTML dari cache setelah batas 2,5 detik, lalu browser mendapat `app.js` baru dari jaringan. HTML itu belum memiliki `gMasuk`. **Akibat.** `addEventListener` dipanggil pada `null` dan inisialisasi berhenti, termasuk login sandi dan pemuatan antrean. **Perbaikan.** Gunakan URL aset berversi agar HTML mengambil JavaScript dari rilis yang sama. Pastikan kontrol Google yang opsional dapat absen tanpa menghentikan aplikasi selama transisi.

### Rendah

11. **Navigasi lintas situs bisa membatalkan alur OAuth yang sah.** [api/google.js:40](api/google.js:40)  
    **Pemicu.** Saat alur Google berjalan, browser mengikuti navigasi tingkat atas dari situs lain ke callback dengan `state` yang tidak cocok. Cookie `SameSite=Lax` tetap dikirim pada navigasi `GET` tersebut, lalu respons menghapusnya. **Akibat.** Callback Google yang sah berikutnya gagal. **Perbaikan.** Biarkan cookie tetap ada jika `state` tidak cocok. Hapus cookie hanya setelah callback dengan `state` yang cocok diterima. [Aturan `SameSite=Lax` di MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#samesitesamesite-value)

12. **Blob pencacah kedaluwarsa tetap menumpuk.** [api/_lib.js:90](api/_lib.js:90)  
    **Pemicu.** Percobaan login memakai banyak username valid yang belum pernah dipakai, termasuk username yang tidak terdaftar. **Akibat.** Setiap kunci membuat objek baru. `until` hanya mereset hitungan pada pembacaan berikutnya, sehingga objek yang tak pernah dipakai lagi tetap menghabiskan penyimpanan. **Perbaikan.** Gunakan penyimpanan dengan TTL otomatis atau hapus pencacah kedaluwarsa melalui pekerjaan terjadwal.

**Verifikasi.** `node --test` lulus 70/70. Simulasi lokal tambahan mengonfirmasi hilangnya antrean saat login ulang Google, callback yang diabaikan saat ada token kedaluwarsa, dan kegagalan inisialisasi dengan HTML lama. Temuan server ditelusuri dari kode dan dokumentasi, tanpa pengujian terhadap deployment aktif. Working tree bersih.