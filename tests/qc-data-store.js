// QC 8/12: data bersama Gandi (lat/long, alamat, kota kosong) dimuat dari GitHub -> dilengkapi otomatis,
// lalu semua tab, Buat Plan, unduhan Excel dicek tanpa error. Data: argumen 1 atau data/plan-data.json.
const { chromium } = require('playwright'); const fs = require('fs');
const raw = fs.readFileSync(process.argv[2] || __dirname + '/../data/plan-data.json', 'utf8');
let fail = 0; const ok = (c, m, x) => { console.log((c ? 'OK  ' : 'GAGAL ') + m + (x !== undefined ? ' | ' + x : '')); if (!c) fail++; };
const GEO = { road: 'Jalan Uji', suburb: 'Kel Uji', city_district: 'Kec Uji', town: 'Pinrang', state: 'Sulawesi Selatan' };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await ctx.route('https://api.github.com/**', r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ sha: 'shaQC', content: Buffer.from(raw).toString('base64') }) }));
  await ctx.route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ address: GEO }) }));
  for (const u of ['https://*.tile.openstreetmap.org/**', 'https://fonts.*/**', 'https://photon.komoot.io/**', 'https://router.project-osrm.org/**', 'https://valhalla*/**', 'https://*.openstreetmap.de/**']) await ctx.route(u, r => r.abort());
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('qc')) { localStorage.clear(); localStorage.setItem('perencana-distribusi-v1-gh-token', 'TOKEN-UJI'); sessionStorage.setItem('qc', 1); } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/net::ERR|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  await p.goto('file://' + __dirname + '/local.html'); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => state.stores.length) === JSON.parse(raw).stores.length, 'data bersama dimuat');
  await p.waitForFunction(() => state.stores.every(s => s.alamat && s.kota), null, { timeout: 60000 }).catch(() => {});
  const S = await p.evaluate(() => state.stores.map(s => ({ n: s.nama, lat: s.lat, lng: s.lng, al: s.alamat, k: s.kota })));
  ok(S.every(s => s.lat != null && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180), 'semua store punya lat/long', S.filter(s => s.lat == null).length);
  ok(S.every(s => s.al && s.k), 'semua store punya alamat & kota', S.filter(s => !s.al || !s.k).map(s => s.n).join(', '));
  const kurang = JSON.parse(raw).stores.filter(s => !s.alamat || !s.kota || s.lat == null).length;
  if (kurang) ok(await p.evaluate(() => unsaved), 'perubahan otomatis menunggu tombol Simpan', kurang + ' store dilengkapi');
  const ek = JSON.parse(raw).stores.filter(s => s.antaran === 'Ekspedisi' && s.aktif !== false).map(s => s.id);
  await p.click('#btnPlan');
  await p.waitForFunction(() => plan && !planDirty && !(typeof deepJob !== 'undefined' && deepJob.run), null, { timeout: 240000 }).catch(() => {});
  const R = await p.evaluate(() => ({ err: plan && plan.error, un: spareUn(), rit: weeksTotal(planWeeks || [plan]).rit, siapa: [...new Set((planWeeks || [plan]).flatMap(P => P.unserved.map(u => u.store.nama.replace('Lazuna Chicken ', '') + (u.reason ? ' (' + u.reason + ')' : ''))))] }));
  ok(!R.err, 'Buat Plan selesai', JSON.stringify(R));
  ok(R.un === 0, 'semua kunjungan terlayani', R.un);
  if (ek.length) ok(await p.evaluate(ek => { const W = planWeeks || [plan]; const tr = W.flatMap(P => P.trips); const eks = adaEks(state);
    return tr.every(t => t.stops.every(x => ek.includes(x.store.id) === (eks && isEksVeh(t.veh)))) && (eks || W.every(P => P.unserved.every(u => !ek.includes(u.store.id)))); }, ek),
    'store Ekspedisi hanya diantar kendaraan ekspedisi (atau tidak masuk plan bila tak ada)', ek.length);
  for (const t of ['plan', 'gantt', 'peta', 'store', 'kendaraan', 'istirahat', 'parameter']) { await p.click(`[data-tab="${t}"]`); await p.waitForTimeout(700); ok(await p.isVisible('#p-' + t), 'tab ' + t); }
  for (const a of ['excel', 'unduhStore', 'template']) {
    const has = await p.evaluate(a => !!document.querySelector(`[data-act="${a}"]`), a); if (!has) { console.log('lewati ' + a + ' (tak ada tombol)'); continue; }
    const dl = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.evaluate(a => document.querySelector(`[data-act="${a}"]`).click(), a)]).then(x => x[0]).catch(e => null);
    ok(!!dl, 'unduh ' + a, dl && dl.suggestedFilename());
  }
  ok(!errs.length, 'tanpa error halaman/console', errs.slice(0, 5).join(' || '));
  await b.close(); process.exit(fail ? 1 : 0);
})();
