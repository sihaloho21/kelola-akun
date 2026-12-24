# Kelola Akun — Manajer Profil Aman

Website statis (HTML/CSS/JavaScript vanilla, tanpa build step) untuk mencatat dan
merencanakan pengelolaan profil **Gmail, Facebook, dan TikTok** dari satu meja kontrol.
Data tersimpan lokal di browser memakai `localStorage` — tidak ada server, tidak ada
pengiriman data ke mana pun.

## Cara menjalankan lokal

Pilihan 1 — buka langsung:

```text
Buka file index.html di browser (Chrome/Edge/Firefox).
```

Pilihan 2 — server lokal sederhana:

```bash
# Python 3
python3 -m http.server 8000
# lalu buka http://localhost:8000

# atau Node.js
npx serve .
```

Catatan: data `localStorage` terikat pada origin. Data saat membuka file langsung
(`file://`) berbeda dari data saat memakai `http://localhost:8000`. Gunakan menu
**Pengaturan → Backup JSON** untuk memindahkan data antar-browser/origin.

## Fitur

- **Pusat Kontrol** — statistik akun/sesi/antrean/proxy, peringatan (tanpa URL/proxy,
  2FA belum aktif, proxy mau kedaluwarsa, antrean terlambat), aktivitas terbaru.
- **Data Akun** — CRUD profil (nama, platform, UID/username, email, grup, kategori,
  browser, status sesi rinci, URL, pengingat 2FA, catatan), cari & filter,
  pilih banyak + tandai status/hapus massal, favorit.
- **Tambah Banyak** — format aman `Nama | Platform | Email/Username | URL`, dan format
  FBMAM `UID|PASSWORD|2FA|EMAIL` yang diterima **dengan password dan secret 2FA dibuang**.
- **Profil Browser** — buka sesi manual per profil, tandai ditutup, salin proxy.
- **Foto & Info Profil** — catat folder foto/sampul, nama, bio, checklist sinkron manual.
- **Antrean & Log** — rencana konten per profil (judul, caption, hashtag, jadwal,
  status Draft/Siap/Terposting, salin caption) dan log aktivitas.
- **Proxy** — pool proxy (tipe HTTP/HTTPS/SOCKS5, host, port, username, negara,
  penyedia, kedaluwarsa, status), tambah banyak dari format umum, penugasan ke profil.
- **Pengaturan** — tema gelap navy-cyan / hijau, browser & grup bawaan,
  backup/pulihkan JSON, ekspor/impor CSV.
- Pintasan keyboard: `/` cari profil, `n` tambah profil.

## Batasan keselamatan (sengaja)

Aplikasi ini adalah **perencana dan pencatat**, bukan bot. Yang sengaja **tidak** dibuat:

- Menyimpan password, secret/kunci 2FA TOTP, cookie sesi, token akses, atau password proxy.
  Jika ditempel lewat impor massal, rahasia itu dibuang dan diberi peringatan.
- Auto-login / auto-fill password & kode 2FA, runner `.exe`, Runner Key.
- Menyelesaikan CAPTCHA atau melewati checkpoint platform secara otomatis.
- Komentar massal, auto-like, auto-nonton Reels, auto-follow, posting/upload otomatis.
- Mengubah/menghapus email akun secara massal otomatis.
- Menjalankan koneksi lewat proxy — proxy dicatat dan ditugaskan di sini,
  tetapi tetap dipasang manual di Chrome/HP.

Login, pemasangan proxy, pembaruan foto/info, dan upload konten selalu dilakukan
manual oleh pemilik akun.

## Struktur file

```text
index.html   — kerangka halaman dan sidebar
styles.css   — tema gelap navy-cyan dan tema hijau
app.js       — seluruh logika aplikasi dan penyimpanan localStorage
README.md    — dokumen ini
```

## Privasi

- Tidak ada data contoh pribadi; aplikasi mulai kosong.
- Semua data hanya ada di browser pengguna. Menghapus data browser akan menghapus
  data aplikasi — lakukan Backup JSON secara berkala.
- Jangan pernah menempelkan password/secret ke kolom catatan; aplikasi ini memang
  dirancang agar rahasia itu tidak perlu disimpan di mana pun di dalamnya.
