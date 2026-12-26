# Rapor Perkembangan Siswa (multi-guru, Vercel + Supabase)

## Pasang (sekali saja)
1. Buat proyek gratis di https://supabase.com.
2. SQL Editor: jalankan seluruh isi `supabase/schema.sql`.
3. Authentication > Sign In / Providers: **matikan** "Allow new users to sign up".
4. Authentication > Users > Add user: buat akun tiap guru (centang Auto Confirm).
5. SQL Editor: daftarkan email yang sama ke tabel `guru` (contoh ada di baris terakhir schema.sql).
6. Project Settings > API: salin URL dan anon key ke `config.js`.
7. Push ke GitHub, lalu di Vercel pilih Add New Project, Framework "Other", tanpa build command.

## Memindahkan data lama
Login sebagai **satu** guru saat database masih kosong, lalu pulihkan file backup JSON
(atau `rapor_state.json` lama) lewat menu Alat. Guru lain login setelah itu.

## Cara kerja
- Perubahan tersimpan otomatis; data guru lain ditarik tiap 10 detik.
- Dua guru mengubah kolom berbeda: keduanya dipertahankan. Kolom sama: simpanan terakhir menang.
- Versi lama dicadangkan di tabel `rapor_riwayat`.
- Link orang tua hanya membuka data anaknya. Hapus baris di `link_ortu` untuk mencabut link.
- Gemini API key disimpan di browser masing-masing guru, tidak dibagikan.

## Batasan
- Semua guru terdaftar dapat melihat dan mengubah semua data.
- Baru mendukung satu kelas.
- Butuh koneksi internet.
