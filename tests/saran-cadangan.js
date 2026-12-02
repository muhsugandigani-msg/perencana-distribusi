// Uji saran kendaraan cadangan: jam shift 7 -> ada sisa, banner menyarankan kendaraan nonaktif + tombol Aktifkan (AU_URL=l2.html, DEEP=1 untuk optimasi)
const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1300,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
const d=JSON.parse(fs.readFileSync('/home/user/perencana-distribusi/data/plan-data.json'));const st=d.state||d;st.savedPlan=null;st.params.optimasiMendalam=process.env.DEEP==='1';st.params.jamShift=7;
await p.addInitScript(s=>{try{if(!sessionStorage.getItem('x')){localStorage.setItem('perencana-distribusi-v1',s);sessionStorage.setItem('x',1)}}catch(e){}},JSON.stringify(st));
await p.goto(process.env.AU_URL);await p.waitForTimeout(1200);
await p.evaluate(dp=>{state.params.jamShift=7;state.params.optimasiMendalam=dp;},process.env.DEEP==='1');await p.click('#btnPlan');
for(let i=0;i<120;i++){await p.waitForTimeout(1000);const t=await p.evaluate(()=>{const e=document.getElementById('spareNote');return e?e.innerText:null});if(t&&/Aktifkan|tidak menolong|sudah aktif/.test(t))break;}
console.log(await p.evaluate(()=>({tab,un:planWeeks&&weeksTotal(planWeeks).un,js:state.params.jamShift,err:plan&&plan.error})));console.log(await p.evaluate(()=>document.getElementById('spareNote')&&document.getElementById('spareNote').innerText));
await p.locator('#spareNote').screenshot({path:'saran-cadangan.png'});
const btn=p.locator('[data-spare]').first();if(await btn.count()){await btn.click();await p.waitForTimeout(3000);console.log('after',await p.evaluate(()=>({un:weeksTotal(planWeeks).un,rit:weeksTotal(planWeeks).rit,akt:state.vehicles.map(v=>v.aktif)})));}
console.log('errs',errs);await b.close();})();
