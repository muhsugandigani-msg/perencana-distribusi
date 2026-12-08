// Ukur waktu mesin dan pastikan hasil sama dengan versi lain: node tests/waktu-mesin.js <engine-lama.js> <engine-baru.js> [data.json]
const A = require(process.argv[2]), B = require(process.argv[3]); const d = require(process.argv[4] || '../data/plan-data.json');
const sig = W => JSON.stringify(W.map(P => ({ t: P.trips.map(t => [t.day, t.vIdx, t.shift, t.dep, t.ret, t.km, t.stops.map(s => s.store.id + '@' + s.arr)]), u: P.unserved.map(u => u.store.id + u.day), c: P.opt && P.opt.cost })));
for (const [m, lv] of [[false, 'sedang'], [true, 'rendah']]) {
  const run = E => { const s = JSON.parse(JSON.stringify(d)); s.params.tingkatOptimasi = lv; const t = Date.now(); const W = E.buildWeeks(s, { mendalam: m }); return [sig(W), Date.now() - t]; };
  const [a, ta] = run(A), [b, tb] = run(B); console.log(m ? 'optimasi ' + lv : 'plan cepat', '| hasil sama:', a === b, '| lama', ta, 'ms, baru', tb, 'ms');
}
