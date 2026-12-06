# Panduan Pemasangan SIDUK Desa: Firebase + GitHub + Cloudflare Pages

Versi ini memakai tiga layanan:

- **Firebase Authentication**: login akun admin dan petugas RT/RW.
- **Firebase Firestore**: tempat menyimpan data penduduk, mutasi, pengaduan, dan riwayat.
- **GitHub**: tempat menyimpan kode aplikasi.
- **Cloudflare Pages**: tempat menayangkan aplikasi di alamat HTTPS, otomatis setiap kali kode di GitHub diubah.

Waktu yang dibutuhkan: sekitar 45 sampai 60 menit.

---

## Bagian 1. Yang perlu disiapkan

1. Akun Google desa, misalnya `sidukdesa@gmail.com`. Gunakan satu akun ini untuk semua layanan.
2. Akun GitHub (gratis), memakai email yang sama jika memungkinkan.
3. Akun Cloudflare (gratis).
4. Folder paket berisi `web/`, `firestore.rules`, dan panduan ini.

---

## Bagian 2. Membuat proyek Firebase

1. Buka `console.firebase.google.com`, login dengan akun Google desa.
2. Klik **Create a project** (atau **Add project**). Beri nama `siduk-desa`.
3. Google Analytics boleh dimatikan. Klik **Create project**, lalu tunggu sampai selesai.

### 2a. Mengaktifkan login email dan PIN

1. Di menu kiri, pilih **Build > Authentication**, lalu klik **Get started**.
2. Buka tab **Sign-in method**, pilih **Email/Password**, aktifkan, lalu klik **Save**.

Catatan: aplikasi memakai nama akun seperti `rt03-balong` yang diubah otomatis menjadi alamat email internal. Anda tidak perlu email sungguhan untuk petugas.

### 2b. Membuat database Firestore

1. Di menu kiri, pilih **Build > Firestore Database**, lalu klik **Create database**.
2. Pilih lokasi **asia-southeast2 (Jakarta)** agar cepat dari Indonesia.
3. Pilih **Start in production mode**, lalu klik **Create**.

---

## Bagian 3. Membuat akun admin

1. Di **Authentication > Users**, klik **Add user**.
   - Email: `admin@siduk.app`
   - Password: PIN admin Anda, minimal 6 karakter. Contoh: `Desa2026`.
2. Setelah akun dibuat, salin **User UID** (deretan huruf dan angka di baris akun).
3. Di **Firestore Database**, klik **Start collection**.
   - Collection ID: `admins`
   - Document ID: tempel **User UID** tadi.
   - Tambahkan satu field, misalnya `aktif` bertipe boolean bernilai `true`, lalu klik **Save**.

Koleksi `admins` inilah yang menandai akun sebagai admin. Akun yang tidak ada di koleksi ini tidak bisa masuk sebagai admin.

---

## Bagian 4. Memasang aturan keamanan

1. Di Firestore Database, buka tab **Rules**.
2. Hapus isi yang ada, lalu tempel seluruh isi file `firestore.rules`.
3. Klik **Publish**.

Tanpa langkah ini, data bisa dibaca oleh siapa saja atau tidak bisa diakses sama sekali.

---

## Bagian 5. Menyambungkan kode ke proyek Firebase

1. Di Firebase Console, klik ikon roda gigi (**Project settings**), lalu scroll ke **Your apps**.
2. Klik ikon **</>** (Web). Beri nama `siduk-web`, jangan centang Hosting, lalu klik **Register app**.
3. Salin objek `firebaseConfig` yang muncul.
4. Buka file `web/firebase-config.js` dengan Notepad atau TextEdit. Ganti isinya dengan nilai dari langkah 3, misalnya:

```js
window.SIDUK_FIREBASE_CONFIG = {
  apiKey: 'AIza...',
  authDomain: 'siduk-desa.firebaseapp.com',
  projectId: 'siduk-desa',
  storageBucket: 'siduk-desa.firebasestorage.app',
  messagingSenderId: '123456789',
  appId: '1:123456789:web:abc123'
};
```

Kunci `apiKey` boleh terlihat di browser. Yang melindungi data adalah login dan aturan di Bagian 4.

---

## Bagian 6. Menyimpan kode di GitHub

1. Login ke `github.com`, klik **+ > New repository**.
2. Nama: `siduk-desa`. Pilih **Private** agar tidak dibaca publik. Klik **Create repository**.
3. Klik **uploading an existing file**, lalu seret ke area unggah:
   - Folder `web/` beserta seluruh isinya.
   - File `firestore.rules`.
   - File `PANDUAN-FIREBASE.md`.
4. Klik **Commit changes**.

Struktur repository yang benar (folder `web/` tetap ada):

```
web/
  index.html
  backend.js
  firebase-config.js
  sw.js
  manifest.webmanifest
  _headers
  icons/
firestore.rules
PANDUAN-FIREBASE.md
```

---

## Bagian 7. Menayangkan aplikasi lewat Cloudflare Pages

1. Login ke `dash.cloudflare.com`.
2. Di menu kiri, pilih **Workers & Pages**, lalu klik **Create application**.
3. Pilih tab **Pages**, lalu **Connect to Git**.
4. Hubungkan akun GitHub Anda, lalu pilih repository `siduk-desa`.
5. Isi pengaturan build:
   - **Framework preset**: None
   - **Build command**: kosongkan
   - **Build output directory**: `web`
6. Klik **Save and Deploy**. Tunggu sampai muncul tanda berhasil.

Aplikasi akan tersedia di alamat seperti `https://siduk-desa.pages.dev`. Setiap perubahan yang Anda commit ke GitHub akan tampil otomatis dalam beberapa menit.

---

## Bagian 8. Setup awal dari aplikasi

1. Buka alamat aplikasi, lalu pilih **Admin Desa**. Masukkan PIN admin (kolom nama akun tidak perlu diisi), lalu klik **Masuk**.
2. Buka menu **Dusun & Akun**.
3. Di kartu **Nama Dusun**, tambahkan setiap dusun, misalnya `Dusun Balong`.
4. Di kartu **Daftarkan Akun RT/RW**, isi untuk setiap petugas:
   - Nama akun: huruf kecil tanpa spasi, misalnya `rt03-balong`
   - PIN: **minimal 6 karakter** (berbeda dari versi Google Sheets yang minimal 4)
   - Sisanya sama seperti sebelumnya.
   Akun login dibuat otomatis oleh aplikasi.
5. Menu **Impor Data** bisa dipakai untuk memasukkan data warga dari Excel atau CSV.

Setelah itu, buka alamat aplikasi di HP petugas, masuk dengan nama akun dan PIN, lalu pasang ke layar utama seperti biasa.

---

## Bagian 9. Batasan yang perlu diketahui

Versi gratis Firebase tidak memiliki server tambahan, jadi beberapa hal perlu dilakukan secara manual:

- **Mengganti PIN petugas**: aplikasi belum bisa mengganti PIN dari menu admin. Caranya: (1) hapus akun di aplikasi lewat tombol Hapus; (2) di Firebase Console, buka **Authentication > Users**, cari akun tersebut, klik ikon titik tiga, lalu **Delete account**; (3) daftarkan ulang akun dengan PIN baru.
- **Menghapus petugas**: tombol Hapus di aplikasi menghapus data petugas, tetapi akun login tetap ada di Firebase. Hapus juga di **Authentication > Users** jika ingin benar-benar menutup aksesnya.
- **Cadangan data**: belum ada tombol ekspor di aplikasi. Untuk cadangan rutin, minta bantuan teknis untuk membuat fitur ekspor, atau gunakan fitur export Firestore dari Firebase Console bila tersedia di paket Anda.
- **Kuota gratis**: Firestore gratis hingga sekitar 50.000 bacaan dan 20.000 tulisan per hari, dengan penyimpanan 1 GiB. Untuk satu desa, pemakaian harian biasanya jauh di bawah batas ini. Authentication gratis. Cloudflare Pages dan GitHub untuk proyek privat juga gratis dalam pemakaian wajar. Batas dan kebijakan dapat berubah, jadi cek halaman harga resmi masing-masing layanan secara berkala.
- **Akses akun Google desa**: jika akun Google desa dikunci atau kehilangan akses, Firebase dan GitHub ikut terkunci. Simpan kredensial di tempat aman dan minta lebih dari satu pengurus mengetahuinya.

---

## Bagian 10. Memperbarui aplikasi

1. Ubah file di GitHub (atau unggah ulang file baru).
2. Jika `index.html` atau `backend.js` diubah, buka `web/sw.js` dan naikkan angka pada baris `const VERSI = 'siduk-v6-3';` menjadi `siduk-v6-4`. Ini membuat HP memuat versi baru.
3. Commit perubahan. Cloudflare akan menayangkan versi baru secara otomatis.
4. Tutup dan buka lagi aplikasi di HP.

Perubahan aturan keamanan dilakukan di Firebase Console (tab Rules), bukan di GitHub. Setiap kali `firestore.rules` diubah, salin ulang isinya ke Firebase Console lalu klik **Publish**.

---

## Mengelola jenis bantuan

Admin bisa menambah atau menghapus jenis bantuan sendiri dari menu **Dusun & Akun > Jenis Bantuan**.

- Saat admin pertama kali membuka aplikasi, daftar awal (PKH, BPNT, PBI-JKN, BLT Desa, PIP) dibuat otomatis. Daftar ini hanya dibuat sekali, jadi jenis yang sudah dihapus admin tidak akan muncul lagi.
- Jenis baru langsung muncul sebagai pilihan saat RT/RW mendata warga.
- Jenis yang masih dipakai oleh data warga tidak bisa dihapus. Hapus dulu dari data warga yang bersangkutan.
- Nama jenis tidak bisa diubah. Jika salah tulis, hapus lalu tambahkan ulang, selama belum dipakai warga.

## Rekap mutasi (datang dan pindah)

Menu **Mutasi** dan **Rekap** menampilkan setiap kedatangan dan kepindahan dengan kolom:

- **Dari**: untuk kedatangan, asal warga di luar desa. Untuk kepindahan, dusun, RW, dan RT asalnya.
- **Ke**: untuk kedatangan, dusun, RW, dan RT tujuannya. Untuk kepindahan, tujuan warga di luar desa.
- **Nama** warga yang bersangkutan.

Di menu **Rekap** juga tersedia **Rincian Mutasi per Dusun** dan **Penerima per Jenis Bantuan**.

## Peristiwa penting (kelahiran, kematian, pernikahan, perceraian)

Menu **Peristiwa** dipakai RT/RW maupun admin untuk mencatat empat jenis peristiwa.

- **Cari otomatis**: ketik nama atau NIK. Jika warga sudah ada di data penduduk, pilih dari daftar, dan datanya terisi sendiri.
- **Isi manual**: jika warga belum ada di aplikasi, pilih **Isi manual** lalu isi nama (dan NIK jika ada).
- **Kematian**: warga yang dipilih dari data penduduk dikeluarkan dari data penduduk, sama seperti pindah keluar. Aplikasi meminta konfirmasi sebelum melakukannya.
- **Pernikahan** dan **perceraian**: status perkawinan warga dan pasangannya (jika ada di data penduduk) diubah menjadi Menikah atau Cerai Hidup.
- **Kelahiran**: bayi dicatat sebagai peristiwa. Bayi tidak otomatis masuk data penduduk, jadi tambahkan lewat menu Input jika ingin didaftarkan sebagai warga.

## Lampiran pengaduan (foto dan dokumen bukti)

- **RT/RW**: pada form Kirim Pengaduan, pilih **Pilih berkas** (maksimal 5 berkas) sebelum mengirim. Berkas otomatis diunggah setelah pengaduan tersimpan.
- **Admin**: pada setiap pengaduan, tekan **Tambah foto/dokumen** untuk melampirkan bukti tambahan.
- **Lihat lampiran**: tekan tombol **Lihat lampiran (n)** untuk melihat foto atau daftar dokumen, lalu **Unduh** untuk menyimpan.
- **Format**: foto (JPG, PNG, atau dari kamera), PDF, DOC, dan DOCX.
- **Ukuran**: foto diperkecil otomatis agar cukup kecil untuk disimpan. Dokumen maksimal 600 KB per berkas.

Berkas disimpan di Firestore, sehingga tidak memerlukan paket berbayar Firebase Storage. Kuota gratis Firestore (1 GiB) cukup untuk ratusan pengaduan dengan foto.

## Mengubah dan menghapus catatan

Setiap catatan bisa diubah atau dihapus dengan tombol **Ubah** dan **Hapus**:

- **Pengaduan**: judul dan isi bisa diubah. Menghapus pengaduan juga menghapus lampirannya.
- **Peristiwa**: tanggal, keterangan, dan nama pasangan bisa diubah. Nama warga dari data penduduk diubah lewat menu Data Warga.
- **Mutasi**: tanggal, asal, tujuan, dan keterangan bisa diubah.
- **Data warga**: semua isian bisa diubah kecuali NIK. Pindah wilayah dilakukan lewat menu Mutasi.

Penghapusan mengembalikan data penduduk seperti sebelumnya:
- Menghapus **kematian** mengembalikan warga ke data penduduk.
- Menghapus **kepindahan** mengembalikan warga ke data penduduk.
- Menghapus **kedatangan** menghapus warga yang ditambahkan dari kedatangan tersebut.
- Menghapus **pernikahan** atau **perceraian** mengembalikan status perkawinan warga seperti sebelumnya.

Jika NIK warga sudah terdaftar lagi saat pemulihan, data tidak akan ditimpa dan perlu dicek manual.

## Daftar warga dari foto KK (khusus RT/RW)

Di menu **Input**, tekan **Mulai dari foto KK**, pilih foto atau scan KK (bisa lebih dari satu halaman), lalu tekan **Baca KK**.

- Sistem membaca No. KK, alamat, dan setiap anggota: NIK, nama, tempat dan tanggal lahir, jenis kelamin, hubungan dalam KK, status perkawinan, agama, pekerjaan, dan pendidikan.
- Hasilnya ditampilkan di layar **Periksa Hasil Baca KK**. Perbaiki yang salah, centang warga yang akan disimpan, lalu tekan **Simpan warga terpilih**.
- Pembacaan dilakukan di browser dan gratis. Pertama kali dipakai, pembaca teks (sekitar 10 MB) diunduh dari internet, sehingga butuh koneksi. Setelah itu sekitar 10 sampai 30 detik per foto, tergantung ukuran foto.
- Foto yang terang, lurus, dan tidak terpotong memberi hasil paling akurat. Selalu periksa hasilnya, karena pembacaan foto tidak selalu sempurna.
- NIK yang sudah terdaftar di aplikasi akan dilewati dan diberi tahu.
