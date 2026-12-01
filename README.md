# Perencana Distribusi

Web untuk membuat plan distribusi mingguan, Gantt armada, dan peta rute.
Satu file statis (`index.html`), tanpa server. Data bersama ada di `data/plan-data.json`: setiap kali web dibuka
(dan saat tab dibuka lagi) data itu dimuat otomatis tanpa token, jadi semua perangkat melihat data yang sama.
Menyimpan ke data bersama butuh token GitHub (menu Data → Simpan bersama (GitHub)).

Build: `python3 src/build.py <node_modules berisi leaflet@1.9.4 & xlsx@0.18.5> [folder keluaran]`.

Peta: OpenStreetMap (abu-abu) + rute jalan dari OSRM demo server. Library: Leaflet 1.9.4, SheetJS 0.18.5 (cdnjs).

## Struktur
- `index.html` — aplikasi siap pakai (yang dilayani GitHub Pages).
- `src/` — sumber: `engine.js` (mesin penjadwalan), `app.js` (antarmuka), `template.html` (tampilan), `sample.json` (contoh data Lazuna).
- `tests/` — skrip uji (Node + Playwright).
