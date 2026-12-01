/**
 * Membuat Google Form "Pengecekan Produk Supplier" + Spreadsheet penampung jawaban.
 *
 * Cara pakai:
 *   1. Buka https://script.google.com -> Proyek baru.
 *   2. Hapus isi Code.gs, tempel seluruh file ini, lalu Simpan.
 *   3. Pilih fungsi `buatFormCekProduk` -> klik Jalankan -> izinkan akses.
 *   4. Buka menu Eksekusi/Log: link edit form, link isi form, dan link spreadsheet tercetak di sana.
 *   5. Tambahkan pertanyaan "Foto Produk" (Upload file) secara manual — lihat README.md.
 *      (Google tidak mengizinkan pertanyaan upload file dibuat lewat skrip/API.)
 */

// Isi daftar supplier agar "Nama Supplier" jadi pilihan dropdown.
// Biarkan kosong [] bila ingin diketik bebas.
var DAFTAR_SUPPLIER = [];

var JENIS_PRODUK = ['Paha Atas', 'Paha Bawah', 'Dada Isi', 'Dada Tulang', 'Sayap'];

function buatFormCekProduk() {
  var form = FormApp.create('Pengecekan Produk Supplier');
  form.setDescription('Form pengecekan produk yang diterima dari supplier: tanggal, supplier, jenis produk, berat timbangan (gram), dan foto produk.')
      .setProgressBar(false)
      .setShowLinkToRespondAgain(true)
      .setConfirmationMessage('Terima kasih, data pengecekan produk sudah tersimpan.');

  // 1. Tanggal
  form.addDateItem()
      .setTitle('Tanggal')
      .setHelpText('Tanggal produk dicek.')
      .setRequired(true);

  // 2. Nama Supplier
  if (DAFTAR_SUPPLIER.length) {
    form.addListItem()
        .setTitle('Nama Supplier')
        .setChoiceValues(DAFTAR_SUPPLIER)
        .setRequired(true);
  } else {
    form.addTextItem()
        .setTitle('Nama Supplier')
        .setRequired(true);
  }

  // 3. Jenis Produk
  form.addMultipleChoiceItem()
      .setTitle('Jenis Produk')
      .setChoiceValues(JENIS_PRODUK)
      .setRequired(true);

  // 4. Berat timbangan (gram) — hanya angka > 0
  var validasiBerat = FormApp.createTextValidation()
      .setHelpText('Isi angka berat dalam gram, contoh: 1250')
      .requireNumberGreaterThan(0)
      .build();
  form.addTextItem()
      .setTitle('Berat Timbangan (gram)')
      .setHelpText('Angka saja, satuan gram. Contoh: 1250')
      .setValidation(validasiBerat)
      .setRequired(true);

  // 5. Foto Produk -> ditambahkan manual (lihat README.md)

  // Spreadsheet penampung jawaban
  var ss = SpreadsheetApp.create('Jawaban - Pengecekan Produk Supplier');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  Logger.log('Edit form   : ' + form.getEditUrl());
  Logger.log('Link isi    : ' + form.getPublishedUrl());
  Logger.log('Spreadsheet : ' + ss.getUrl());
  Logger.log('LANGKAH TERAKHIR: buka link edit form, tambahkan pertanyaan "Foto Produk" tipe Upload file (lihat README.md).');
}
