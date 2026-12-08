// Jarak jalan untuk store luar kota (ekspedisi, >150 km): server matriks menolak pasangan >150 km,
// jadi pasangan ekspedisi diambil lewat /route. Uji: tidak ada error server, semua pasangan yang perlu terisi.
// Data: argumen 1 atau data/plan-data.json (jarakJalan dikosongkan agar semua diambil ulang).
const { chromium } = require('playwright'); const fs = require('fs');
const data = JSON.parse(fs.readFileSync(process.argv[2] || __dirname + '/../data/plan-data.json', 'utf8')); delete data.jarakJalan; delete data.savedPlan;
const hav = (a, b) => { const R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
let fail = 0; const ok = (c, m, x) => { console.log((c ? 'OK  ' : 'GAGAL ') + m + (x !== undefined ? ' | ' + x : '')); if (!c) fail++; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(); let nMat = 0, nRoute = 0, tolak = 0;
  const H = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  await ctx.route('https://api.github.com/**', r => r.fulfill({ status: 200, headers: H, body: JSON.stringify({ sha: 'x', content: Buffer.from(JSON.stringify(data)).toString('base64') }) }));
  await ctx.route('https://valhalla1.openstreetmap.de/**', r => { const u = new URL(r.request().url()); const j = JSON.parse(u.searchParams.get('json'));
    if (u.pathname.includes('sources_to_targets')) { nMat++; if (j.sources.some(s => j.targets.some(t => hav(s, t) > 150))) { tolak++; return r.fulfill({ status: 400, headers: H, body: JSON.stringify({ error: 'Path distance exceeds the max distance limit: 150000 meters' }) }); }
      return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ sources_to_targets: j.sources.map(s => j.targets.map(t => ({ distance: hav(s, t) * 1.4, time: 1 }))) }) }); }
    nRoute++; const L = j.locations; let km = 0; for (let i = 1; i < L.length; i++) km += hav(L[i - 1], L[i]) * 1.4;
    return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ trip: { summary: { length: km, has_toll: false }, legs: [] } }) }); });
  for (const u of ['https://*.tile.openstreetmap.org/**', 'https://fonts.*/**', 'https://nominatim.openstreetmap.org/**', 'https://photon.komoot.io/**']) await ctx.route(u, r => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + __dirname + '/local.html'); await p.waitForTimeout(1500);
  await p.click('#btnPlan');
  await p.waitForFunction(() => plan && !planDirty && !roadJob.run && roadJob.done > 0, null, { timeout: 400000 }).catch(() => {});
  await p.waitForTimeout(3000);
  const R = await p.evaluate(() => ({ err: roadJob.err, miss: jarakMissing().miss.length, est: plan.jarak && plan.jarak.est, un: spareUn(), note: (document.getElementById('roadNote') || {}).textContent || '' }));
  ok(!R.err, 'tanpa error server rute', R.err); ok(R.miss === 0, 'semua pasangan yang perlu sudah berjarak jalan', R.miss);
  ok(!R.est, 'plan tidak memakai jarak perkiraan', R.est); ok(tolak === 0, 'tidak ada permintaan matriks yang ditolak (>150 km)', tolak);
  console.log('permintaan matriks', nMat, 'rute', nRoute, 'belum terlayani', R.un);
  ok(!errs.length, 'tanpa error halaman', errs.join('; '));
  await b.close(); process.exit(fail ? 1 : 0);
})();
