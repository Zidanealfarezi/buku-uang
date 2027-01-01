# Review: hapus akun

Kode ditulis Codex, diperiksa Claude Code. Semua temuan di bawah sudah diperbaiki dan punya tes.

| # | Temuan | Perbaikan |
|---|---|---|
| 1 | Cadangan ETag di `changeData` terhapus. Kalau Blob menulis ETag bacaan dengan cara berbeda, semua penyimpanan catatan gagal (503) | Cadangan dikembalikan |
| 2 | Setiap akun Google baru membuat server membaca file semua pengguna untuk mencari penghapusan yang terputus | Tautan Google kini dihapus paling akhir, jadi pencarian itu tidak perlu |
| 3 | Kembali dari halaman Google dapat menampilkan dialog hapus yang terkunci | Halaman dimuat ulang |
| 4 | Setiap penyimpanan memeriksa akun sampai tiga kali tambahan | Cukup satu kali, setelah menulis |
