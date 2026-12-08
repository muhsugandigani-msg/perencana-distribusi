// Uji: lat/long store tidak boleh kosong bila link titik maps berisi koordinat
// (muat data bersama yang rusak, upload Excel dengan titik desimal hilang, link /maps/search/lat,+lng).
const { chromium } = require('playwright'); const XLSX = require('../deps/xlsx'); const fs = require('fs');
const { parseKoordinat } = require('../src/engine.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK  ' : 'GAGAL ') + m); if (!c) fail++; };
const s1 = parseKoordinat('https://www.google.com/maps/search/-5.160000,+119.449706?entry=tts&g_ep=EgoyMDI2');
ok(s1 && s1.lat === -5.16 && s1.lng === 119.449706, 'link /maps/search/lat,+lng terbaca');
(async () => {
  const data = JSON.parse(fs.readFileSync(__dirname + '/../data/plan-data.json'));
  // data rusak seperti 8/12: lat/lng null, sebagian bernilai tanpa titik desimal
  data.stores.forEach((s, i) => { if (i % 2) { s.lat = null; s.lng = null; } else if (s.lat != null) { s.lat = -51019978; s.lng = 1194786111; } });
  const b = await chromium.launch(); const ctx = await b.newContext();
  await ctx.route('https://api.github.com/**', r => r.abort()); await ctx.route('https://*.tile.openstreetmap.org/**', r => r.abort());
  await ctx.route('https://fonts.*/**', r => r.abort()); await ctx.route('https://nominatim.openstreetmap.org/**', r => r.abort()); await ctx.route('https://photon.komoot.io/**', r => r.abort());
  await ctx.addInitScript(d => { if (!sessionStorage.getItem('x')) { localStorage.setItem('perencana-distribusi-v1', d); sessionStorage.setItem('x', 1); } }, JSON.stringify(data));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + __dirname + '/local.html'); await p.waitForTimeout(500);
  const kosong = await p.evaluate(() => state.stores.filter(s => s.lat == null || s.lng == null || Math.abs(s.lat) > 90).map(s => s.nama));
  ok(kosong.length === 0, 'data rusak dipulihkan dari link saat dimuat (kosong: ' + kosong.length + ')');
  const g = await p.evaluate(() => state.stores.find(s => s.id === 's0'));
  ok(g.lat === -5.1019978 && g.lng === 119.4786111, 'gudang -5.1019978, 119.4786111');
  // upload Excel: lat Excel tanpa titik desimal + link benar; baris baru dengan link /search/
  const rows = [['Nama store', 'Link titik maps', 'Latitude', 'Longitude'],
    ['Lazuna Chicken Panakkukang', 'https://www.google.com/maps?q=-5.1631663,119.4525599', -51631663, 1194525599],
    ['Lazuna Chicken Sunu', '', -51263022, 1194287397],
    ['Store Uji Search', 'https://www.google.com/maps/search/-5.123459,+119.409518?entry=tts', '', '']];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Store'); const up = __dirname + '/../up-koord.xlsx'; XLSX.writeFile(wb, up);
  await p.click('[data-tab="store"]'); await p.setInputFiles('#fileStore', up); await p.waitForTimeout(600); fs.unlinkSync(up);
  const r = await p.evaluate(() => ['Lazuna Chicken Panakkukang', 'Lazuna Chicken Sunu', 'Store Uji Search'].map(n => { const s = state.stores.find(x => x.nama === n); return [s.lat, s.lng]; }));
  ok(r[0][0] === -5.1631663 && r[0][1] === 119.4525599, 'upload: lat Excel rusak diabaikan, pakai link');
  ok(r[1][0] === -5.1263022 && r[1][1] === 119.4287397, 'upload: tanpa link, lat Excel rusak tidak menimpa koordinat lama');
  ok(r[2][0] === -5.123459 && r[2][1] === 119.409518, 'upload: store baru dari link /search/');
  const ls = await p.evaluate(() => { saveLocal(true); return 0; }) + await p.evaluate(() => JSON.parse(localStorage.getItem('perencana-distribusi-v1')).stores.filter(s => s.lat == null).length);
  ok(ls === 0, 'tersimpan di perangkat tanpa lat kosong');
  ok(!errs.length, 'tanpa error halaman ' + errs.join('; '));
  await b.close(); process.exit(fail ? 1 : 0);
})();
