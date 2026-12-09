// Uji tombol "Unduh data store": file berisi semua store dengan kolom template, dan upload ulang tidak mengubah data.
const { chromium } = require('playwright'); const XLSX = require(process.env.XLSX_PATH || '../deps/xlsx');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 800 }, acceptDownloads: true });
  if (process.env.DATA) { const d = require('fs').readFileSync(process.env.DATA, 'utf8'); await p.route(/^https?:/, r => r.abort()); await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('x')) { localStorage.setItem(k, v); sessionStorage.setItem('x', 1); } }, ['perencana-distribusi-v1', d]); }
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + __dirname + '/local.html'); await p.click('[data-tab="store"]');
  const snap = () => p.evaluate(() => JSON.stringify(state.stores.map(s => { const c = { ...s }; delete c.alamatAuto; return c; })));
  const before = await snap(); const n = await p.evaluate(() => state.stores.length);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlS')]);
  const f = '/tmp/unduh-store.xlsx'; await dl.saveAs(f);
  const wb = XLSX.readFile(f); const rows = XLSX.utils.sheet_to_json(wb.Sheets.Store, { header: 1 });
  const tpl = await p.evaluate(() => ["No", ...STORE_HEAD]);
  const ok1 = JSON.stringify(rows[0]) === JSON.stringify(tpl) && rows.length - 1 === n && rows.slice(1).every((r, k) => r[0] === k + 1) && wb.SheetNames.includes('Petunjuk');
  console.log('nama file', dl.suggestedFilename(), '| baris', rows.length - 1, 'store', n, '| header sama template', ok1);
  await p.setInputFiles('#fileStore', f); await p.waitForTimeout(800);
  const after = await snap();
  const msg = await p.evaluate(() => document.querySelector('.imp')?.textContent);
  const ok2 = before === after; console.log(msg, '| data tak berubah setelah upload ulang:', ok2);
  if (!ok2) { const A = JSON.parse(before), B = JSON.parse(after); A.forEach((s, i) => { if (JSON.stringify(s) !== JSON.stringify(B[i])) console.log('beda', JSON.stringify(s), JSON.stringify(B[i])); }); }
  // menu Data
  await p.click('#btnMenu'); const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="unduhStore"]')]);
  console.log('menu Data:', dl2.suggestedFilename());
  await p.screenshot({ path: '/tmp/unduh-store.png', clip: { x: 0, y: 0, width: 1400, height: 420 } });
  console.log('error', errs); await b.close(); process.exit(ok1 && ok2 && !errs.length ? 0 : 1);
})();
