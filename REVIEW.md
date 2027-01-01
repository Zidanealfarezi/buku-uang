# Review: kunci aplikasi (PIN dan sidik jari)

Kode dan tes oleh Claude Code, review oleh Codex (satu putaran, dua bagian).

| # | Temuan Codex | Hasil |
|---|---|---|
| 1 | Lupa PIN pada akun Google bisa menghilangkan catatan yang hanya ada di memori | Diperbaiki: ditahan sampai terkirim |
| 2 | Tab lama yang ditinggal melewatkan PIN yang baru dipasang | Diperbaiki |
| 3 | Keluar saat offline tidak mengakhiri sesi di tab lain | Dibiarkan: perilaku lama, bukan dari fitur ini |
| 4 | Lupa PIN membuang isian tanpa peringatan | Diperbaiki: konfirmasi memperingatkan |
| 5 | Penanda lupa PIN hilang kalau penyimpanan penuh | Diperbaiki |
| 6 | Penutup tampilan bisa hilang saat aplikasi masih di latar | Diperbaiki |
| 7 | Tanda tangan WebAuthn tidak diperiksa | Dibiarkan: pemeriksaan di HP hanya bisa dilewati orang yang bisa mengubah kode atau data aplikasi, dan orang itu sudah melewati kunci |
| 8 | `inert` tidak dikenal browser lama | Diperbaiki: isi juga disembunyikan |
| 9 | Jeda hilang saat penyimpanan penuh | Diperbaiki: ukuran data dibuat tetap |
| 10 | Pemeriksaan tertunda menerima pengaturan lama | Diperbaiki |
| 11 | Menutup dialog tidak membatalkan perubahan PIN | Diperbaiki |
| 12 | Hitung mundur macet kalau jam dimundurkan | Diperbaiki |
| 13 | Sidik jari gagal disimpan tetapi tampak aktif | Diperbaiki |
| 14 | Safari bisa menolak permintaan sidik jari otomatis | Dibiarkan: tombolnya selalu tersedia, kegagalan otomatis tidak mengganggu |

Batas yang diterima: data di HP tidak dienkripsi, dan memajukan jam HP melewati jeda salah PIN.
