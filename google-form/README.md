# Google Form — Pengecekan Produk Supplier

Skrip `BuatFormCekProduk.gs` membuat Google Form beserta Spreadsheet jawabannya, berisi:

| No | Pertanyaan | Tipe | Wajib |
|----|------------|------|-------|
| 1 | Tanggal | Tanggal | Ya |
| 2 | Nama Supplier | Jawaban singkat (atau dropdown bila `DAFTAR_SUPPLIER` diisi) | Ya |
| 3 | Jenis Produk | Pilihan ganda: Paha Atas, Paha Bawah, Dada Isi, Dada Tulang, Sayap | Ya |
| 4 | Berat Timbangan (gram) | Jawaban singkat, validasi angka > 0 | Ya |
| 5 | Foto Produk | Upload file (gambar) — **ditambah manual** | Ya |

## Langkah membuat form

1. Buka <https://script.google.com> → **Proyek baru**.
2. Hapus isi `Code.gs`, tempel seluruh isi `BuatFormCekProduk.gs`, lalu **Simpan**.
3. (Opsional) Isi `DAFTAR_SUPPLIER`, misal `['PT Ayam Jaya', 'CV Unggas Makmur']`, agar nama supplier dipilih dari dropdown.
4. Pilih fungsi `buatFormCekProduk` → **Jalankan** → izinkan akses akun Google.
5. Buka **Log eksekusi**: tercetak link edit form, link untuk diisi, dan link spreadsheet.

## Menambahkan pertanyaan Foto Produk (manual, ±1 menit)

Google tidak menyediakan cara membuat pertanyaan *Upload file* lewat Apps Script maupun Forms API, jadi langkah ini dilakukan di tampilan form:

1. Buka link **edit form** dari log.
2. Klik pertanyaan **Berat Timbangan (gram)**, lalu klik **⊕ Tambah pertanyaan**.
3. Judul: `Foto Produk`, tipe: **Upload file** → klik **Lanjutkan**.
4. Aktifkan **Izinkan jenis file tertentu saja** → centang **Gambar**.
5. Jumlah file maksimum: 1 (atau sesuai kebutuhan), ukuran maks: 10 MB.
6. Aktifkan **Wajib**.

Catatan: pertanyaan upload file mengharuskan pengisi **login akun Google**. Foto tersimpan di Google Drive pemilik form
(folder otomatis bernama sesuai judul form), dan link fotonya muncul di kolom spreadsheet jawaban.
