// Data sama di semua perangkat (2026-12-01): data bersama dimuat otomatis tanpa token, tanya bila perangkat punya data lokal lebih baru,
// cek ulang saat tab dibuka lagi, banner bila GitHub tak terjangkau. Mock api.github.com memakai data/plan-data.json.
const { chromium } = require('playwright'); const fs = require('fs');
const real = JSON.parse(fs.readFileSync(__dirname + '/../data/plan-data.json', 'utf8'));
(async () => {
  const b = await chromium.launch(); let remote = JSON.stringify(real), sha = 'shaA', block = false, gets = 0; const errs = []; let ok = true;
  const ck = (name, cond, extra) => { console.log((cond ? 'OK  ' : 'GAGAL ') + name + (extra !== undefined ? ' | ' + extra : '')); if (!cond) ok = false; };
  const mk = async (vp) => {
    const ctx = await b.newContext(vp ? { viewport: vp, isMobile: true, hasTouch: true } : { viewport: { width: 1400, height: 900 } });
    await ctx.route('https://api.github.com/**', r => { if (block) return r.abort(); gets++; if ((r.request().headers()['authorization'] || '').includes('BAD')) return r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, body: '{}' }); const H = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ sha, content: Buffer.from(remote).toString('base64') }) }); });
    await ctx.route('https://*.tile.openstreetmap.org/**', r => r.abort()); await ctx.route('https://fonts.*/**', r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); return p;
  };
  const url = 'file://' + __dirname + '/local.html';
  const nm = p => p.evaluate(() => state.params.namaPlan + '|' + state.stores.length + '|' + state._savedAt);
  // A. tablet dengan data lama di browser, tanpa token -> data bersama dipakai
  let p = await mk({ width: 800, height: 1200 });
  await p.goto(url); await p.evaluate(() => { const s = JSON.parse(JSON.stringify(state)); s.params.namaPlan = 'LAMA TABLET'; s._savedAt = 1000; localStorage.setItem(LS_KEY, JSON.stringify(s)); }); await p.reload(); await p.waitForTimeout(900);
  ck('A data lama tablet diganti data bersama', await p.evaluate(() => state._savedAt) === real._savedAt && await p.evaluate(() => state.stores.length) === real.stores.length, await nm(p));
  ck('A plan tersimpan langsung tampil', await p.evaluate(() => !!plan && !plan.error));
  ck('A status', /Data bersama/.test(await p.textContent('#saveState')), await p.textContent('#saveState'));
  // B. data lokal lebih baru (simpan tanpa token) -> ditanya
  await p.evaluate(() => { state.params.namaPlan = 'EDIT TABLET'; save(); }); await p.click('#btnSave'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(900);
  const q = await p.textContent('#confirmBox'); ck('B ditanya pakai yang mana', /berbeda dengan data bersama/.test(q) && !/Kirim/.test(q), q.slice(0, 140));
  await p.click('#confirmBox [data-ci="0"]'); await p.waitForTimeout(300);
  ck('B pilih data bersama', await p.evaluate(() => state._savedAt) === real._savedAt, await nm(p));
  await p.reload(); await p.waitForTimeout(900); ck('B buka lagi tidak ditanya', await p.evaluate(() => $('#confirmBox').hidden));
  // C. tetap pakai data perangkat -> tidak ditanya lagi sampai data bersama berubah
  await p.evaluate(() => { state.params.namaPlan = 'EDIT TABLET 2'; save(); }); await p.click('#btnSave'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(900); await p.click('#confirmBox [data-ci="1"]'); await p.waitForTimeout(200);
  ck('C tetap data perangkat', (await nm(p)).startsWith('EDIT TABLET 2'));
  await p.reload(); await p.waitForTimeout(900); ck('C buka lagi tidak ditanya', await p.evaluate(() => $('#confirmBox').hidden), await nm(p));
  const r2 = JSON.parse(remote); r2.params.namaPlan = 'LAPTOP BARU'; r2._savedAt = Date.now() + 5000; remote = JSON.stringify(r2); sha = 'shaB';
  await p.reload(); await p.waitForTimeout(900); ck('C data bersama lebih baru -> otomatis dipakai', (await nm(p)).startsWith('LAPTOP BARU'), await nm(p));
  // D. web tetap terbuka, laptop menyimpan -> saat tab dibuka lagi data terbaru masuk
  const r3 = JSON.parse(remote); r3.params.namaPlan = 'LAPTOP LEBIH BARU'; r3._savedAt = Date.now() + 9000; remote = JSON.stringify(r3); sha = 'shaC';
  await p.evaluate(() => { lastSharedCheck = 0; window.dispatchEvent(new Event('focus')); }); await p.waitForTimeout(600);
  ck('D cek ulang saat tab dibuka lagi', (await nm(p)).startsWith('LAPTOP LEBIH BARU'), await nm(p));
  const g = gets; await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(300); ck('D tidak cek berulang < 20 dtk', gets === g);
  await p.evaluate(() => { state.params.namaPlan = 'SEDANG DIEDIT'; save(); lastSharedCheck = 0; }); sha = 'shaD';
  await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(500);
  ck('D perubahan belum disimpan tidak ditimpa', (await nm(p)).startsWith('SEDANG DIEDIT'));
  // E. GitHub tidak terjangkau (mis. Artifact) -> banner link
  const p2 = await mk({ width: 390, height: 844 }); block = true; await p2.goto(url); await p2.waitForTimeout(900);
  const bn = await p2.evaluate(() => { const b = document.getElementById('sharedWarn'); return b ? b.textContent : ''; });
  ck('E banner link data bersama', /github\.io\/perencana-distribusi/.test(bn), bn.slice(0, 90));
  block = false;
  // F. tampilan HP dengan data asli
  const p3 = await mk({ width: 390, height: 844 }); await p3.goto(url); await p3.waitForTimeout(1200);
  const ov = await p3.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ck('F HP: tidak ada geser horizontal halaman', ov <= 1, 'lebih ' + ov + 'px');
  await p3.screenshot({ path: process.env.SHOT || '/tmp/hp.png' });
  for (const t of ['kendaraan', 'store', 'gantt', 'peta']) { await p3.evaluate(t => setTab(t), t); await p3.waitForTimeout(500); const o = await p3.evaluate(() => document.documentElement.scrollWidth - innerWidth); ck('F HP tab ' + t, o <= 1, 'lebih ' + o + 'px'); if (process.env.SHOT) await p3.screenshot({ path: process.env.SHOT.replace('.png', '-' + t + '.png') }); }
  // G. tablet dengan token kedaluwarsa + data lama -> tetap memuat data bersama
  const p4 = await mk({ width: 1280, height: 800 }); await p4.goto(url);
  await p4.evaluate(() => { const s = JSON.parse(JSON.stringify(state)); s.params.namaPlan = 'TABLET 30 NOV'; s._savedAt = 1000; localStorage.setItem(LS_KEY, JSON.stringify(s)); localStorage.setItem(LS_KEY + '-gh-token', 'github_pat_BAD' + 'x'.repeat(30)); });
  await p4.reload(); await p4.waitForTimeout(1200);
  ck('G token kedaluwarsa tetap memuat data bersama', (await nm(p4)).startsWith('SEDANG') === false && !(await nm(p4)).startsWith('TABLET 30 NOV'), await nm(p4));
  ck('G pesan token tidak berlaku', /kedaluwarsa|tidak berlaku/.test(await p4.textContent('#toast')), await p4.textContent('#toast'));
  // H. menu Muat data bersama terbaru
  await p4.evaluate(() => { state.params.namaPlan = 'UBAH LOKAL'; save(); });
  await p4.click('#btnMenu'); await p4.click('[data-act="muatbersama"]'); await p4.waitForTimeout(200);
  ck('H tanya dulu bila ada perubahan', /akan diganti/.test(await p4.textContent('#confirmBox')));
  await p4.click('#confirmBox [data-ci="0"]'); await p4.waitForTimeout(600);
  ck('H data bersama dimuat', !(await nm(p4)).startsWith('UBAH LOKAL'), await nm(p4));
  ck('tanpa error JS', !errs.length, errs.join(' ; '));
  await b.close(); process.exit(ok ? 0 : 1);
})();
