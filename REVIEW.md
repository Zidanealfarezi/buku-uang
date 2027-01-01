# Review: ganti dan lupa password

Rencana dan tampilan oleh Antigravity, server oleh Claude Code, review oleh Codex. Percobaan review pertama ditolak filter Codex; percobaan kedua berjalan dalam dua bagian (server dan tampilan).

## Temuan Claude Code
| # | Temuan | Hasil |
|---|---|---|
| 1 | Logout (dan ganti password) yang bertepatan dengan penyimpanan menghapus seluruh data akun, foto baru, atau cadangan. Berasal dari fitur hapus akun (PR #5) | Diperbaiki |
| 2 | Kode pemulihan baru tampil setelah sinkronisasi selesai | Diperbaiki |
| 3 | Pesan "Akun dibuat" menutupi tombol Salin kode | Diperbaiki |

## Temuan Codex
| # | Tingkat | Temuan | Hasil |
|---|---|---|---|
| 1 | Tinggi | Kabar token akun lain yang terlambat bisa dipakai tab akun ini | Diperbaiki |
| 2 | Tinggi | Pemulihan harian yang gagal karena sesi berakhir menghilangkan salinan pembatalan sebelumnya | Diperbaiki |
| 3 | Sedang | Tab lain yang keluar saat password diganti menghapus profil sesi | Diperbaiki |
| 4 | Sedang | Form lupa password bisa dikirim saat halaman Google disiapkan, sehingga kode baru tidak sempat terlihat | Diperbaiki |
| 5 | Sedang | Tab lama membuat kode baru tanpa peringatan bahwa kode sebelumnya batal | Diperbaiki |
| 6 | Rendah | Kartu Keamanan tetap tersembunyi setelah internet kembali | Diperbaiki |
| 7 | Tinggi | Simpan tanpa `If-Match` kalau Blob menolak ETag hasil bacaannya sendiri; dua perangkat bisa saling menimpa | Dibiarkan. Sudah ada sebelumnya dan disengaja: tanpa itu semua penyimpanan gagal dalam keadaan yang sama |
