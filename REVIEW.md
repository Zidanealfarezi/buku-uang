# Review: pengingat jatuh tempo

Rencana, tampilan, dan service worker oleh Antigravity. Server, Android, dan perbaikan oleh Claude Code. Review oleh Codex (satu putaran, dua bagian).

| # | Temuan Codex | Hasil |
|---|---|---|
| 1 | Satu browser bisa menerima pengingat dua akun (server dan tab lama) | Diperbaiki |
| 2 | Jadwal bisa mengirim saat akun sedang dihapus | Diperbaiki: akun diperiksa lagi tepat sebelum mengirim |
| 3 | Jadwal bisa kehabisan waktu pada satu akun | Diperbaiki: perangkat satu akun dikirim bersamaan. Antrean persisten belum perlu untuk jumlah pengguna sekarang |
| 4 | Permintaan lama dari sesi yang berakhir menghapus pendaftaran baru | Diperbaiki |
| 5 | Tulisan bersamaan melewatkan pengingat atau penghapusan | Diperbaiki |
| 6 | Tagihan lewat tempo ikut dihitung di luar hari 1, 3, 7 | Dibiarkan: jadwal itu hanya menentukan kapan mengirim. Saat ada pesan, jumlahnya lengkap |
| 7 | Kunci langganan rusak diterima | Diperbaiki |
| 8 | Tab lain menyalakan lagi pengingat yang dimatikan | Diperbaiki |
| 9 | Dialog izin tidak muncul di APK Android 13 ke atas | Diperbaiki: activity didaftarkan sesuai contoh resmi |
| 10 | Keluar akun mencabut langganan akun berikutnya | Diperbaiki |
| 11 | Pengingat tampak aktif setelah sinkronisasi gagal | Diperbaiki |
| 12 | Ketukan notifikasi gagal membuka Hutang | Diperbaiki untuk jendela yang gagal difokuskan dan APK. Tab yang masih memakai versi lama cukup dimuat ulang |
