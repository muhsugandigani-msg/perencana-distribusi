# Perencana Distribusi Motor

Salinan Perencana Distribusi (fitur & tampilan sama) untuk armada **sepeda motor**.
Dibuka di https://muhsugandigani-msg.github.io/perencana-distribusi/motor/

Perbedaan dengan versi armada (folder induk):
- Jenis kendaraan: Motor Box, Motor Bebek, Motor Matic, Motor Roda Tiga, Motor Listrik (+ Ekspedisi). Kendaraan baru default Motor Box 120 kg, bensin.
- Kapasitas ditampilkan dalam kg (ton hanya bila ≥ 1.000 kg).
- Rute jalan dihitung dengan profil sepeda motor (Valhalla `motorcycle`), jalan tol selalu diblok karena motor dilarang masuk tol.
- Data contoh: 3 Motor Box + 1 Motor Roda Tiga; berat store contoh diperkecil; faktor lalu lintas lebih rendah (motor lebih lincah di kemacetan).
- Data bersama terpisah: `motor/data/plan-data.json` (data versi armada tidak tersentuh). Penyimpanan browser juga terpisah (`perencana-distribusi-motor-v1`).
  Token GitHub versi armada di browser yang sama ikut dipakai.

Build: `python3 motor/src/build.py <node_modules berisi leaflet@1.9.4 & xlsx@0.18.5> [folder keluaran]`.
