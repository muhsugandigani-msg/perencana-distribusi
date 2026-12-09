/* ===== Aplikasi ===== */
const LS_KEY = "perencana-distribusi-motor-v1";
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const uid = p => p + Math.random().toString(36).slice(2, 8);
const fmtNum = (n, d = 0) => (+n || 0).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const tonSub = kg => Math.abs(+kg || 0) >= 1000 ? fmtNum((+kg || 0) / 1000, 2) + " t" : ""; // versi motor: tampilkan ton hanya bila ≥ 1.000 kg
const ton = kg => Math.abs(+kg || 0) < 1000 ? fmtNum(+kg || 0) + " kg" : fmtNum((+kg || 0) / 1000, 2) + " t";
const dayColor = d => getComputedStyle(document.documentElement).getPropertyValue("--d" + d).trim() || "#2563eb";
const JENIS = ["Motor Box", "Motor Bebek", "Motor Matic", "Motor Roda Tiga", "Motor Listrik", "Ekspedisi"];
/* Versi MOTOR (Gandi 2026-12-09): rute dihitung dengan profil sepeda motor dan jalan tol selalu dihindari
   (sepeda motor tidak boleh masuk tol). Bila server rute menolak profil motor, dipakai profil mobil tanpa tol. */
let motoCosting = "motorcycle";
function rteOpts(cfg) { const o = { exclude_tolls: true, use_tolls: 0 }; if (motoCosting === "motorcycle") o.use_highways = 0.2; return { costing: motoCosting, costing_options: { [motoCosting]: o } }; }
function costingDitolak(j) { return motoCosting !== "auto" && j && j.error && /costing|unsupported|not supported|invalid/i.test(String(j.error) + " " + String(j.error_code || "")); }


let state = loadState();
let plan = null, planDirty = true, ganttRs = null, ganttW = 0;
let planWeeks = null, weekSel = 0, planSavedAt = 0; const weekCache = { meta: null }; // plan per minggu (siklus 1x per 2–5 minggu)
let tab = "kendaraan";

function loadState() {
  let ls = null;
  try { const raw = localStorage.getItem(LS_KEY); if (raw) ls = JSON.parse(raw); } catch (e) {}
  try {
    if (window.INIT_STATE && !(ls && ls._stamp && ls._stamp === window.INIT_STATE._stamp)) return normalize(clone(window.INIT_STATE));
    if (ls) return normalize(ls);
  } catch (e) { console.warn("Data tersimpan rusak, memuat contoh", e); }
  return normalize(clone(SAMPLE));
}
function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
function arrObj(v) { return Array.isArray(v) ? v.filter(isObj) : []; }
function cleanJarak(J) { // matriks jarak jalan: {cfg, k:[titik], d:{"i:j": km}}
  if (!isObj(J) || typeof J.cfg !== "string" || !Array.isArray(J.k) || !isObj(J.d)) return undefined;
  const k = J.k.map(String).filter(x => /^-?\d+\.\d+,-?\d+\.\d+$/.test(x)); if (k.length !== J.k.length) return undefined;
  const d = {}; for (const key in J.d) { const v = J.d[key]; if (/^\d+:\d+$/.test(key) && typeof v === "number" && isFinite(v) && v >= 0 && v < 5000) d[key] = v; }
  return { cfg: J.cfg, k, d, t: +J.t || 0 };
}
function normalize(s) {
  if (!isObj(s)) throw new Error("format data tidak dikenali");
  s.vehicles = arrObj(s.vehicles); s.stores = arrObj(s.stores); s.breaks = isObj(s.breaks) ? s.breaks : {};
  for (let d = 0; d < 7; d++) s.breaks[d] = arrObj(s.breaks[d]);
  s.params = Object.assign(clone(SAMPLE.params), isObj(s.params) ? s.params : {});
  s.params.lalin = Object.assign(clone(SAMPLE.params.lalin), isObj(s.params.lalin) ? s.params.lalin : {});
  if (!Array.isArray(s.params.hari) || s.params.hari.length !== 7) s.params.hari = clone(SAMPLE.params.hari);
  s.params.aktivitas = arrObj(s.params.aktivitas);
  if (!Array.isArray(s.params.lalin.jamSibuk)) s.params.lalin.jamSibuk = clone(SAMPLE.params.lalin.jamSibuk);
  s.params.lalin.jamSibuk = arrObj(s.params.lalin.jamSibuk);
  ["pusat", "fPusat", "fPusatLuar", "fPinggir"].forEach(k => delete s.params.lalin[k]);
  const num = v => v === "" || v == null || isNaN(+v) ? null : +v;
  s.stores.forEach(x => { x.id = String(x.id || uid("s")); x.nama = String(x.nama ?? ""); const dl = v => [...new Set(v.map(Number).filter(d => d >= 0 && d < 7))].sort((a, b) => a - b); if (!Array.isArray(x.hariOperasi)) x.hariOperasi = Array.isArray(x.hariTetap) && x.hariTetap.length ? x.hariTetap : [0, 1, 2, 3, 4, 5, 6]; x.hariOperasi = dl(x.hariOperasi); delete x.hariTetap; x.lat = num(x.lat); x.lng = num(x.lng); if (x.lat != null && (Math.abs(x.lat) > 90 || Math.abs(x.lng ?? 0) > 180)) { x.lat = null; x.lng = null; } if (x.lat == null || x.lng == null) { const pk = parseKoordinat(x.link); if (pk && pk.lat != null) { x.lat = pk.lat; x.lng = pk.lng; } else { x.lat = null; x.lng = null; } } x.beratKg = num(x.beratKg) ?? 0; x.frek = num(x.frek) ?? 1; if (x.frek < 0) x.frek = 0; const mk = num(x.mingguKe); if (mk >= 1 && mk <= 5) x.mingguKe = Math.round(mk); else delete x.mingguKe; const ak = aksesList(x.akses); if (ak.length) x.akses = ak; else delete x.akses; if (x.prioritas !== "Tinggi" && x.prioritas !== "Rendah") delete x.prioritas; });
  // alamat lama "Makassar" pada store contoh -> pakai alamat hasil koordinat
  s.stores.forEach(x => { if (String(x.alamat || "").trim().toLowerCase() === "makassar") { const smp = SAMPLE.stores.find(y => y.id === x.id && Math.abs(y.lat - x.lat) < 1e-6 && Math.abs(y.lng - x.lng) < 1e-6); if (smp) { x.alamat = smp.alamat; x.alamatAuto = true; } } });
  // kolom Kota/Kabupaten baru: store contoh yang alamatnya otomatis ikut alamat & kota dari data contoh
  s.stores.forEach(x => { if (x.kota == null) { const smp = SAMPLE.stores.find(y => y.id === x.id && Math.abs(y.lat - x.lat) < 1e-6 && Math.abs(y.lng - x.lng) < 1e-6); if (smp) { x.kota = smp.kota; if (x.alamatAuto !== false) x.alamat = smp.alamat; } } });
  s.vehicles.forEach(x => { x.id = String(x.id || uid("v")); x.bbm = /solar/i.test(x.bbm || "") ? "Solar" : "Bensin"; for (const k of ["maksKmRit", "maksRadiusKm", "maksRitShift"]) { const v = num(x[k]); if (v != null && v > 0) x[k] = v; else delete x[k]; } if (Array.isArray(x.hariAktif)) { const h = [...new Set(x.hariAktif.map(Number).filter(d => d >= 0 && d < 7))].sort((a, b) => a - b); if (h.length === 7) delete x.hariAktif; else x.hariAktif = h; } else delete x.hariAktif; });
  // kecepatan rata-rata di Parameter (Gandi 2026-12-02); kendaraan dengan kecepatan sama dikosongkan sekali agar ikut parameter (hasil plan tetap sama)
  let preKec = null; // salinan sebelum migrasi kecepatan, agar plan tersimpan tidak dianggap "data berubah"
  if (!s.params.kecV1) { preKec = { vehicles: clone(s.vehicles), params: clone(s.params) }; if (!(+s.params.kecepatan > 0)) s.params.kecepatan = 40; s.params.kecV1 = true; s.vehicles.forEach(x => { if (!(+x.kecepatan > 0) || +x.kecepatan === +s.params.kecepatan) delete x.kecepatan; }); }
  if (!(+s.params.kecepatan > 0)) s.params.kecepatan = 40;
  if (!(+s.params.rasioGudangKgMenit > 0)) s.params.rasioGudangKgMenit = +s.params.rasioKgMenit > 0 ? +s.params.rasioKgMenit : 30; // data lama: rasio gudang = rasio store
  if (!isObj(s.params.ritRapat)) s.params.ritRapat = { aktif: true, km: 5 }; // rit rapat (Gandi 2026-11-27), aktif default
  if (!(+s.params.ritRapat.km > 0)) s.params.ritRapat.km = 5;
  if (!["rendah", "sedang", "tinggi"].includes(s.params.tingkatOptimasi)) s.params.tingkatOptimasi = "sedang";
  ["zonaV2", "metodeZona", "subZona", "zonaMulti", "_subZonaW"].forEach(k => delete s.params[k]); // "Susun per zona" & "Sub-zona per shift" dihapus (Gandi 2026-11-27)
  s.params.fairness = Object.assign(clone(SAMPLE.params.fairness), isObj(s.params.fairness) ? s.params.fairness : {});
  // fairness baru (Gandi 2026-11-26): waktu, jarak, jumlah tugas + antar shift; dinyalakan sekali di tingkat sedang
  if (!s.params.fairness.v2) Object.assign(s.params.fairness, { v2: true, aktif: true, tingkat: "sedang", jam: true, km: true, toko: true, antarShift: true });
  s.params.prioritasSolar = Object.assign(clone(SAMPLE.params.prioritasSolar), isObj(s.params.prioritasSolar) ? s.params.prioritasSolar : {});
  if (!s.params.loadMuatanV1) { s.params.loadMuatanV1 = true; s.params.aktivitas.forEach(x => { if (/loading/i.test(x.nama || "") && x.waktu !== "setelah") x.muatan = true; }); } // loading gudang dihitung dari muatan (Gandi 2026-11-27)
  // baris "Loading di gudang" dihapus: menaikkan/menurunkan barang di gudang dibentuk otomatis dari muatan tiap rit (Gandi 2026-11-27); posisinya disimpan agar urutan & hasil plan tetap sama
  { const mi = s.params.aktivitas.findIndex(x => x.muatan && x.waktu !== "setelah"); if (mi >= 0) { if (s.params.posLoadingGudang == null) s.params.posLoadingGudang = mi; s.params.aktivitas = s.params.aktivitas.filter(x => !(x.muatan && x.waktu !== "setelah")); } s.params.aktivitas.forEach(x => { delete x.muatan; }); }
  s.params.aktivitas.forEach(x => { x.id = x.id || uid("a"); x.hari = x.hari || [true, true, true, true, true, true, true]; x.waktu = x.waktu === "setelah" ? "setelah" : "sebelum"; });
  if (s.params.loadingHariPertama !== "pagi") s.params.loadingHariPertama = "malam";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.params.mingguMulai || ""))) s.params.mingguMulai = SAMPLE.params.mingguMulai || "2026-11-30";
  s.params.jalanBlok = isObj(s.params.jalanBlok) ? s.params.jalanBlok : clone(SAMPLE.params.jalanBlok);
  s.params.jalurGudang = isObj(s.params.jalurGudang) ? s.params.jalurGudang : {};
  s.params.jalanBlok.daftar = arrObj(s.params.jalanBlok.daftar).map(x => Object.assign({ id: uid("j"), aktif: true }, x));
  s.jarakJalan = cleanJarak(s.jarakJalan);
  if (!(isObj(s.savedPlan) && Array.isArray(s.savedPlan.weeks) && s.savedPlan.weeks.length && s.savedPlan.weeks.length <= 12 && s.savedPlan.weeks.every(isObj))) delete s.savedPlan;
  if (preKec && s.savedPlan && s.savedPlan.sig === inputSig(Object.assign({}, s, { vehicles: preKec.vehicles, params: preKec.params }))) s.savedPlan.sig = inputSig(s);
  // Optimasi dimatikan sebagai default (Gandi 2026-12-08: optimasi 30–45 dtk tapi tidak memberi plan lebih baik); dijalankan sekali, centang di Parameter tetap bisa dinyalakan lagi
  if (!s.params.optimasiOffV1) { const pre = clone(s.params); s.params.optimasiMendalam = false; s.params.optimasiOffV1 = true; if (s.savedPlan && s.savedPlan.sig === inputSig(Object.assign({}, s, { params: pre }))) s.savedPlan.sig = inputSig(s); }
  return s;
}
/* Simpan: perubahan baru tersimpan saat tombol "Simpan" (atau Ctrl+S) ditekan.
   Dengan token GitHub, data juga disimpan ke repo agar semua orang yang membuka link melihat data yang sama. */
let unsaved = false, saving = false;
function save() { // dipanggil di setiap perubahan input
  if (deepJob.run) stopDeep();
  planDirty = true; markDirty();
  unsaved = true; saveStatus();
}
const GH = { owner: "muhsugandigani-msg", repo: "perencana-distribusi", path: "motor/data/plan-data.json", branch: "main" };
const GH_API = `https://api.github.com/repos/${GH.owner}/${GH.repo}`;
const shared = { sha: null, at: 0, ok: null, src: "lokal" }; // ok: null = belum dicek, false = tidak terjangkau
function ghToken() { try { return localStorage.getItem(LS_KEY + "-gh-token") || localStorage.getItem("perencana-distribusi-v1-gh-token") || ""; } catch (e) { return ""; } }
function ghHeaders(json) {
  const h = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, t = ghToken();
  if (t) h.Authorization = "Bearer " + t;
  if (json) h["Content-Type"] = "application/json";
  return h;
}
function b64enc(str) { const u = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); }
function b64dec(b64) { const bin = atob(String(b64).replace(/\s/g, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); }
let ghTokenBad = false; // token di browser ini ditolak GitHub (kedaluwarsa/dicabut): membaca tetap jalan tanpa token
async function ghGetFile() { // -> {sha, data} | {sha:null} bila belum ada
  const url = `${GH_API}/contents/${GH.path}?ref=${GH.branch}&t=${Date.now()}`;
  let r = await fetch(url, { headers: ghHeaders(), cache: "no-store" });
  if ((r.status === 401 || r.status === 403) && ghToken()) { // repo publik: baca ulang tanpa token
    const h = ghHeaders(); delete h.Authorization;
    r = await fetch(url, { headers: h, cache: "no-store" });
    if (r.ok && !ghTokenBad) { ghTokenBad = true; setTimeout(() => toast("Token GitHub di perangkat ini kedaluwarsa. Data tetap dimuat; untuk menyimpan, pasang token baru di Data → Simpan bersama (GitHub).", 8000), 400); }
  } else if (r.ok) ghTokenBad = false;
  if (r.status === 404) return { sha: null, data: null };
  if (!r.ok) throw Object.assign(new Error("GitHub " + r.status), { status: r.status });
  const j = await r.json(); let txt = j.content ? b64dec(j.content) : "";
  if (!txt && j.download_url) { const rr = await fetch(`${GH_API}/contents/${GH.path}?ref=${GH.branch}`, { headers: (h => { if (ghTokenBad) delete h.Authorization; h.Accept = "application/vnd.github.raw+json"; return h; })(ghHeaders()), cache: "no-store" }); if (!rr.ok) throw Object.assign(new Error("GitHub " + rr.status), { status: rr.status }); txt = await rr.text(); }
  return { sha: j.sha, data: txt ? JSON.parse(txt) : null };
}
async function ghPutFile(data, sha) {
  const body = { message: "Simpan data plan (" + new Date().toLocaleString("id-ID") + ")", content: b64enc(JSON.stringify(data, null, 1)), branch: GH.branch };
  if (sha) body.sha = sha;
  const r = await fetch(`${GH_API}/contents/${GH.path}`, { method: "PUT", headers: ghHeaders(true), body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error("GitHub " + r.status), { status: r.status });
  return (await r.json()).content.sha;
}
function applyShared(f, quiet) {
  const keep = state.jarakJalan; state = normalize(f.data); mergeJarak(keep); try { mergeJarak(JSON.parse(localStorage.getItem(JARAK_LS) || "null")); } catch (e) {} shared.sha = f.sha; shared.at = +state._savedAt || 0; shared.src = "github";
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {} markSynced(shared.at);
  unsaved = false; if (!loadSavedPlan()) planDirty = true; renderTab(); saveStatus(); // tampilkan plan terakhir yang disimpan; plan baru dibuat saat tombol "Buat Plan" diklik
  if (!quiet) toast("Data bersama terbaru dimuat dari GitHub.");
  lengkapiAlamat();
}
/* Store yang sudah punya koordinat tapi alamat/kota masih kosong (mis. store baru dari upload Excel) diisi otomatis
   sekali per sesi. Hanya di perangkat yang punya token simpan, supaya perangkat lain tidak tertahan "belum disimpan". */
const alamatDicoba = new Set();
async function lengkapiAlamat() {
  if (!ghToken()) return;
  const list = state.stores.filter(s => s.lat != null && s.lng != null && (!String(s.alamat || "").trim() || !String(s.kota || "").trim()) && !alamatDicoba.has(s.id));
  if (!list.length) return;
  list.forEach(s => alamatDicoba.add(s.id));
  const ok = await isiAlamatBanyak(list);
  if (ok) toast(ok + " store dilengkapi alamat/kota otomatis. Klik Simpan agar masuk data bersama.", 6000);
}
/* Data bersama = sumber utama (Gandi 2026-12-01: buka di laptop/tablet/HP datanya harus sama).
   Membaca data bersama TIDAK perlu token (repo publik); token hanya untuk menyimpan.
   Saat dibuka, dan setiap kali tab/aplikasi dibuka lagi, data bersama terbaru dimuat otomatis.
   Bila perangkat ini punya data yang hanya tersimpan di browser ini (lebih baru dari data bersama), pengguna ditanya sekali. */
const SYNC_LS = LS_KEY + "-gh-sync", KEEP_LS = LS_KEY + "-gh-keep";
const PAGES_URL = "https://muhsugandigani-msg.github.io/perencana-distribusi/motor/";
function markSynced(at) { try { localStorage.setItem(SYNC_LS, String(at || 0)); localStorage.removeItem(KEEP_LS); } catch (e) {} }
function fmtAt(t) { return t ? new Date(t).toLocaleString("id-ID", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"; }
let lastSharedCheck = 0;
async function loadShared(again) { // saat web dibuka (again = saat tab dibuka lagi)
  lastSharedCheck = Date.now();
  try {
    const f = await ghGetFile(); shared.ok = true; sharedBanner();
    if (!f.data) { shared.sha = f.sha; saveStatus(); return; }
    if (again && f.sha === shared.sha) return; // tidak ada perubahan
    let d; try { d = normalize(clone(f.data)); } catch (e) { console.warn("Data bersama rusak", e); saveStatus(); return; }
    const at = +d._savedAt || 0, localAt = +state._savedAt || 0;
    if (unsaved || saving) { if (again) return; shared.sha = f.sha; shared.at = at; saveStatus(); toast("Ada data bersama di GitHub. Simpan atau muat ulang untuk melihatnya.", 5000); return; }
    if (at >= localAt || inputSig(d) === inputSig(state)) { applyShared({ sha: f.sha, data: f.data }, !again); return; }
    // perangkat ini punya data lebih baru yang belum masuk data bersama
    shared.sha = f.sha; shared.at = at; saveStatus();
    let kept = ""; try { kept = localStorage.getItem(KEEP_LS) || ""; } catch (e) {}
    if (kept === f.sha) return; // sudah memilih "tetap pakai data perangkat ini" untuk versi data bersama ini
    const keep = () => { try { localStorage.setItem(KEEP_LS, f.sha); } catch (e) {} };
    askConfirm(`Data di perangkat ini (disimpan ${esc(fmtAt(localAt))}) berbeda dengan data bersama (disimpan ${esc(fmtAt(at))}). Pakai yang mana?`, ghToken()
      ? [["Pakai data bersama", () => applyShared({ sha: f.sha, data: f.data })], ["Kirim data perangkat ini ke data bersama", () => commitSave()], ["Tetap pakai data perangkat ini", keep]]
      : [["Pakai data bersama", () => applyShared({ sha: f.sha, data: f.data })], ["Tetap pakai data perangkat ini", keep]]);
  } catch (e) { shared.ok = false; console.warn("Data bersama GitHub tidak bisa dimuat", e); saveStatus(); sharedBanner(); }
  finally { sharedChecked = true; } // jarak jalan diambil setelah "Buat Plan" diklik, bukan saat web dibuka
}
function sharedBanner() { // data bersama tidak terjangkau (mis. dibuka sebagai Artifact/file yang memblokir GitHub, atau offline)
  let b = document.getElementById("sharedWarn");
  if (shared.ok !== false) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "sharedWarn"; b.className = "banner warn sharedwarn"; const h = document.querySelector("header.top"); if (h && h.parentNode) h.parentNode.insertBefore(b, h.nextSibling); else document.body.prepend(b); }
  const onPages = /github\.io$/.test(location.hostname);
  b.innerHTML = onPages ? `<span>Data bersama gagal dimuat (cek internet). Yang tampil data perangkat ini.</span> <button class="btn sm" type="button" id="sharedRetry">Coba lagi</button>`
    : `<span>Versi ini tidak bisa membaca data bersama. Buka link ini agar data sama di semua perangkat:</span> <a href="${PAGES_URL}" target="_blank" rel="noopener">${PAGES_URL.replace("https://", "")}</a>`;
  const r = document.getElementById("sharedRetry"); if (r) r.onclick = () => loadShared();
}
async function muatBersama() { // menu Data → Muat data bersama terbaru (paksa, menimpa data di perangkat ini)
  const go = async () => { try { const f = await ghGetFile(); shared.ok = true; sharedBanner(); if (!f.data) return toast("Data bersama di GitHub masih kosong."); applyShared(f); } catch (e) { shared.ok = false; sharedBanner(); toast("Data bersama tidak bisa dimuat. Cek koneksi internet lalu coba lagi.", 5000); } };
  if (unsaved || (ghToken() && shared.src !== "github" && state._savedAt)) askConfirm("Data di perangkat ini akan diganti dengan data bersama dari GitHub. Lanjutkan?", [["Ya, muat data bersama", go]]);
  else go();
}
function recheckShared() { if (document.visibilityState === "visible" && Date.now() - lastSharedCheck > 20000 && sharedChecked) loadShared(true); }
document.addEventListener("visibilitychange", recheckShared);
window.addEventListener("focus", recheckShared);
window.addEventListener("pageshow", e => { if (e.persisted) { lastSharedCheck = 0; recheckShared(); } });
// Simpan ke browser. Bila kuota penuh (biasanya karena cache garis rute peta), cache itu dikosongkan dulu lalu dicoba lagi;
// bila masih penuh, data disimpan tanpa salinan jarak jalan / plan tersimpan (keduanya bisa dibuat ulang). Data kendaraan, store & parameter tidak pernah dibuang.
let lastLocalNote = "";
function saveLocal(quiet) {
  const put = obj => { try { localStorage.setItem(LS_KEY, JSON.stringify(obj)); return true; } catch (e) { return false; } };
  lastLocalNote = "";
  if (put(state)) return true;
  try { localStorage.removeItem(LS_KEY + "-rute-tanpa-tol"); localStorage.removeItem(LS_KEY + "-osrm"); } catch (e) {}
  if (put(state)) { lastLocalNote = "cache garis rute peta dikosongkan"; return true; }
  const lite = Object.assign({}, state); delete lite.jarakJalan;
  if (put(lite)) { lastLocalNote = "cache garis rute dikosongkan, jarak jalan disimpan terpisah"; return true; }
  delete lite.savedPlan;
  if (put(lite)) { lastLocalNote = "plan tersimpan tidak ikut disimpan di browser (klik Buat Plan saat dibuka lagi)"; return true; }
  if (!quiet) toast("Gagal menyimpan: penyimpanan browser penuh atau diblokir.", 6000);
  return false;
}
// cache garis rute peta dibatasi agar tidak memenuhi penyimpanan browser
const OSRM_MAX = 1200000;
function persistOsrm() {
  const keys = Object.keys(osrmCache);
  const pack = ks => JSON.stringify(Object.fromEntries(ks.map(k => [k, osrmCache[k].map(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5])])));
  let ks = keys, txt = pack(ks);
  while (txt.length > OSRM_MAX && ks.length > 1) { ks = ks.slice(Math.ceil(ks.length / 4)); txt = pack(ks); } // buang yang paling lama
  try { localStorage.setItem(LS_KEY + "-rute-tanpa-tol", txt); }
  catch (e) { try { localStorage.removeItem(LS_KEY + "-rute-tanpa-tol"); } catch (e2) {} }
}
/* Plan terakhir ikut disimpan (di browser & GitHub) agar langsung tampil saat web dibuka, tanpa menghitung ulang. */
function inputSig(st) { // sidik data input (tanpa plan tersimpan / cap waktu / cache jarak)
  const txt = JSON.stringify(st, (k, v) => k === "savedPlan" || k === "_savedAt" || k === "_stamp" || k === "jarakJalan" ? undefined : v);
  let h = 5381; for (let i = 0; i < txt.length; i++) h = (h * 33 + txt.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ":" + txt.length;
}
function packPlans() {
  if (!planWeeks || !planWeeks.length || planWeeks.some(P => !P || P.error)) return undefined;
  const rep = (k, v) => {
    if (v && typeof v === "object" && !Array.isArray(v) && typeof v.id === "string") {
      if ("antaran" in v || "beratKg" in v) { const d = Object.assign({}, v); delete d.id; return { $s: v.id, d }; }
      if ("kapasitasKg" in v) { const d = Object.assign({}, v); delete d.id; return { $v: v.id, d }; }
    }
    return typeof v === "number" && !isFinite(v) ? null : v;
  };
  try { return { at: Date.now(), sig: inputSig(state), weekSel, meta: planWeeks.meta || null, weeks: JSON.parse(JSON.stringify(planWeeks.slice(), rep)) }; } catch (e) { console.warn("Plan tidak bisa disimpan", e); return undefined; }
}
function unpackPlans(SP) {
  const memo = {}, fix = o => {
    if (Array.isArray(o)) return o.map(fix);
    if (!o || typeof o !== "object") return o;
    if (typeof o.$s === "string") { const k = "s" + o.$s; if (memo[k]) return memo[k]; const d = isObj(o.d) ? o.d : {}; const st = state.stores.find(x => x.id === o.$s && x.lat === d.lat && x.lng === d.lng); return memo[k] = st || Object.assign({ id: o.$s }, d); }
    if (typeof o.$v === "string") { const k = "v" + o.$v; if (memo[k]) return memo[k]; const d = isObj(o.d) ? o.d : {}; return memo[k] = state.vehicles.find(x => x.id === o.$v) || Object.assign({ id: o.$v }, d); }
    const r = {}; for (const k in o) r[k] = fix(o[k]); return r;
  };
  const W = SP.weeks.map(fix); if (W.some(P => !isObj(P) || !Array.isArray(P.trips) || !Array.isArray(P.unserved) || !isObj(P.depot))) throw new Error("plan tersimpan rusak");
  W.forEach(P => { if (!(+P.H >= 60)) { P.nMinggu = P.H; P.H = (+state.params.jamShift || 8) * 60; } }); // plan lama: H sempat terisi jumlah minggu
  W.meta = isObj(SP.meta) ? SP.meta : { H: W.length, off: {} }; return W;
}
function loadSavedPlan() { // tampilkan plan terakhir yang disimpan (tanpa menghitung ulang)
  stopDeep(); plan = null; planWeeks = null;
  if (!state.savedPlan) return false;
  try { const W = unpackPlans(state.savedPlan); planWeeks = W; weekCache.meta = W.meta; weekSel = Math.min(W.length - 1, Math.max(0, +state.savedPlan.weekSel || 0)); plan = W[weekSel]; planDirty = state.savedPlan.sig !== inputSig(state); planSavedAt = +state.savedPlan.at || 0; mapDrawn = null; return true; }
  catch (e) { console.warn(e); plan = null; planWeeks = null; return false; }
}
async function commitSave(force) {
  if (saving) return false;
  state._savedAt = Date.now();
  { const SP = packPlans(); if (SP) state.savedPlan = SP; } // plan yang sedang tampil ikut disimpan
  const okLocal = saveLocal(!!ghToken());
  if (!ghToken()) {
    if (!okLocal) return false;
    shared.src = "lokal"; unsaved = false; saveStatus();
    toast("Tersimpan di perangkat ini saja" + (lastLocalNote ? " (" + lastLocalNote + ")" : "") + ". Untuk semua perangkat, pasang token di Data → Simpan bersama (GitHub).", 6500);
    return true;
  }
  saving = true; saveStatus();
  try {
    const cur = await ghGetFile();
    if (!force && cur.sha && cur.sha !== shared.sha) { saving = false; saveStatus(); ghConflict(cur); return false; }
    shared.sha = await ghPutFile(state, cur.sha); shared.at = state._savedAt; shared.ok = true; shared.src = "github"; markSynced(state._savedAt);
    saving = false; unsaved = false; saveStatus(); toast("Tersimpan ke GitHub untuk semua perangkat." + (okLocal ? "" : " (Browser penuh, hanya tersimpan di GitHub.)"), okLocal ? 3500 : 6000);
    return true;
  } catch (e) {
    saving = false; unsaved = true; shared.src = "lokal";
    if (e.status === 409 || e.status === 422) { try { const cur = await ghGetFile(); saveStatus(); ghConflict(cur); return false; } catch (e2) {} }
    saveStatus();
    const why = e.status === 401 ? "token tidak valid atau kedaluwarsa" : e.status === 403 || e.status === 404 ? "token tidak punya izin tulis (Contents: Read and write) ke repo ini" : "koneksi ke GitHub gagal";
    toast((okLocal ? "Tersimpan di browser ini, tetapi gagal ke GitHub: " : "Gagal menyimpan: browser penuh/diblokir dan GitHub gagal (") + why + (okLocal ? "." : "). Coba lagi."), 7000);
    return false;
  }
}
function ghConflict(cur) {
  askConfirm("Data di GitHub sudah berubah sejak dibuka. Timpa dengan data Anda, atau muat yang terbaru (perubahan Anda hilang)?", [
    ["Timpa dengan data saya", () => { shared.sha = cur.sha; commitSave(true); }],
    ["Muat data terbaru", () => { if (cur.data) applyShared(cur); else toast("Data di GitHub kosong."); }]
  ]);
}
function saveStatus() {
  const b = document.getElementById("btnSave"), st = document.getElementById("saveState"); if (!b || !st) return;
  b.classList.toggle("primary", unsaved); b.classList.toggle("dirty", unsaved); b.disabled = saving;
  b.textContent = saving ? "Menyimpan…" : "💾 Simpan";
  const t = state._savedAt ? new Date(state._savedAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const gh = shared.src === "github" && shared.at && shared.at === state._savedAt;
  st.textContent = saving ? "Menyimpan ke GitHub…" : unsaved ? "Belum disimpan" : !t ? "Belum pernah disimpan" : (gh ? "☁ Data bersama · " : ghToken() ? "Belum terkirim ke GitHub · " : "Hanya di perangkat ini · ") + t;
  st.title = ghToken() ? "Token GitHub terpasang: Simpan menyimpan ke repo." : "Tanpa token GitHub: Simpan hanya menyimpan di browser ini. Menu Data → Simpan bersama (GitHub).";
  st.className = "savestate" + (unsaved || (!gh && t && ghToken()) ? " warn" : gh ? " gh" : "");
}
/* Dialog token GitHub */
function ghDialog() {
  const d = $("#ghDlg"); $("#ghTok").value = ""; $("#ghTok").placeholder = ghToken() ? "Token sudah terpasang (isi untuk mengganti)" : "github_pat_…";
  ghStat(ghToken() ? "Token terpasang di browser ini." : "Belum ada token. Simpan hanya ke browser ini.", "");
  if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
}
function ghStat(msg, cls) { const g = $("#ghStatus"); g.textContent = msg; g.className = "gst" + (cls ? " " + cls : ""); }
async function ghTest() {
  const r = await fetch(GH_API, { headers: ghHeaders(), cache: "no-store" });
  if (r.status === 401) return [false, "Token tidak valid atau kedaluwarsa."];
  if (!r.ok) return [false, "Repo tidak bisa diakses dengan token ini (" + r.status + "). Pastikan repo perencana-distribusi dipilih."];
  const j = await r.json();
  return j.permissions && j.permissions.push ? [true, "Token aktif dan bisa menyimpan ke repo. Tekan 💾 Simpan untuk menyimpan bersama."] : [false, "Token hanya bisa membaca. Ubah izin Contents menjadi Read and write."];
}
$("#ghSaveTok").onclick = async () => {
  const v = $("#ghTok").value.trim();
  if (v) { if (!/^[A-Za-z0-9_]{20,255}$/.test(v)) return ghStat("Format token tidak dikenali. Salin ulang token dari GitHub.", "bad"); try { localStorage.setItem(LS_KEY + "-gh-token", v); } catch (e) { return ghStat("Browser memblokir penyimpanan token.", "bad"); } }
  if (!ghToken()) return ghStat("Tempel token terlebih dahulu.", "bad");
  ghStat("Mengetes token…", "");
  try { const [ok, msg] = await ghTest(); ghStat(msg, ok ? "ok" : "bad"); $("#ghTok").value = ""; $("#ghTok").placeholder = "Token sudah terpasang (isi untuk mengganti)"; }
  catch (e) { ghStat("Tidak bisa menghubungi GitHub dari sini. Token tetap tersimpan; coba lagi nanti.", "bad"); }
  saveStatus();
};
$("#ghDel").onclick = () => { try { localStorage.removeItem(LS_KEY + "-gh-token"); } catch (e) {} $("#ghTok").value = ""; $("#ghTok").placeholder = "github_pat_…"; ghStat("Token dihapus dari browser ini. Simpan hanya ke browser ini.", ""); saveStatus(); };
window.addEventListener("beforeunload", e => { if (unsaved) { e.preventDefault(); e.returnValue = ""; } });
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); commitSave(); } });
function toast(msg, ms = 2600) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); }

/* ---------- binding generik ---------- */
function getPath(path) { return path.split(".").reduce((o, k) => o == null ? o : o[k], state); }
function setPath(path, val) { const ks = path.split("."); const last = ks.pop(); const o = ks.reduce((o, k) => o[k], state); o[last] = val; }
document.addEventListener("input", e => {
  const el = e.target; if (!el.dataset || !el.dataset.k) return;
  let v;
  if (el.type === "checkbox") v = el.checked;
  else if (el.dataset.t === "num") v = el.value === "" ? null : parseFloat(String(el.value).replace(",", "."));
  else v = el.value;
  setPath(el.dataset.k, v);
  { const m = el.dataset.k.match(/^stores\.(\d+)\.prioritas$/); if (m && v === "Normal") delete state.stores[+m[1]].prioritas; } // Normal = bawaan, tidak disimpan
  // tampilan turunan
  if (el.dataset.ton) { const s = document.getElementById(el.dataset.ton); if (s) s.textContent = ton(v); }
  if (el.dataset.link) onLink(el, v);
  if (el.dataset.k === "params.titikGudang") onGateLink(v);
  { const m = el.dataset.k.match(/^breaks\.(\d)\.(\d+)\.(mulai|selesai)$/) || el.dataset.k.match(/^params\.lalin\.jamSibuk\.()(\d+)\.(mulai|selesai)$/); if (m) { const r = getPath(el.dataset.k.replace(/\.(mulai|selesai)$/, "")), n = document.getElementById(m[1] !== "" ? "bm" + m[1] + "_" + m[2] : "pk" + m[2]); if (n && r) n.textContent = rangeBad(r); } }
  if (/^params\.(kecepatan|lalin\.f)/.test(el.dataset.k)) { const k = document.getElementById("kecInfo"); if (k) k.innerHTML = kecInfo(state.params); }
  if (el.dataset.alamat != null) { const st = state.stores[+el.dataset.alamat]; if (st) st.alamatAuto = false; }
  save();
});
// lat/lng jalur gudang diisi manual -> link diganti koordinat
document.addEventListener("input", e => {
  const el = e.target; if (!el.dataset || !el.dataset.gate) return;
  const la = parseFloat(String(($("#gLat") || {}).value || "").replace(",", ".")), lo = parseFloat(String(($("#gLng") || {}).value || "").replace(",", "."));
  if (isNaN(la) || isNaN(lo)) return;
  state.params.titikGudang = la + ", " + lo; const li = document.querySelector('[data-k="params.titikGudang"]'); if (li) { li.value = state.params.titikGudang; li.title = li.value; }
  onGateLink(state.params.titikGudang, true); save();
});
let gateTimer = null;
function onGateLink(v, fromLatLng) {
  const P = state.params, r = parseKoordinat(v), msg = $("#gMsg");
  const li = document.querySelector('[data-k="params.titikGudang"]'); if (li) li.title = v || "";
  if (!v) { P.jalurGudang = {}; ["gAlamat", "gKota", "gLat", "gLng"].forEach(id => { const x = document.getElementById(id); if (x) x.value = ""; }); if (msg) msg.textContent = ""; return; }
  if (!r || r.lat == null) { if (msg) { msg.className = "msg bad"; msg.textContent = r && r.short ? "Link pendek tidak terbaca: buka dulu, lalu salin URL lengkapnya, atau isi koordinat." : "Koordinat tidak terbaca dari link."; } return; }
  if (!fromLatLng) { const la = $("#gLat"), lo = $("#gLng"); if (la) la.value = r.lat; if (lo) lo.value = r.lng; }
  const J = P.jalurGudang = isObj(P.jalurGudang) ? P.jalurGudang : {};
  if (J.lat === r.lat && J.lng === r.lng && J.alamat) return;
  J.lat = r.lat; J.lng = r.lng; J.alamat = ""; J.kota = "";
  const ga = $("#gAlamat"), gk = $("#gKota"); if (ga) ga.value = ""; if (gk) gk.value = "";
  if (msg) { msg.className = "msg"; msg.textContent = "Mencari alamat…"; }
  clearTimeout(gateTimer); gateTimer = setTimeout(async () => {
    const lat = r.lat, lng = r.lng, g = await reverseGeocode(lat, lng);
    if (J.lat !== lat || J.lng !== lng) return;
    const m2 = $("#gMsg");
    if (g && g.alamat) { J.alamat = g.alamat; J.kota = g.kota || ""; save(); const a2 = $("#gAlamat"), k2 = $("#gKota"); if (a2) a2.value = J.alamat; if (k2) k2.value = J.kota; if (m2) { m2.className = "msg ok"; m2.textContent = "Alamat & kota terisi otomatis"; } }
    else if (m2) { m2.className = "msg bad"; m2.textContent = "Koordinat terbaca, alamat tidak ditemukan (isi manual)"; }
  }, 700);
}
document.addEventListener("change", e => {
  const el = e.target; if (!el.dataset || !el.dataset.k) return;
  if (el.dataset.rerender) renderTab();
});
document.addEventListener("click", e => {
  const chip = e.target.closest("[data-chip]");
  if (chip) {
    const [path, idx] = chip.dataset.chip.split("|"); const i = +idx;
    if (chip.dataset.mode === "list") {
      const arr = getPath(path); const at = arr.indexOf(i);
      if (at >= 0) arr.splice(at, 1); else { arr.push(i); arr.sort((a, b) => a - b); }
      chip.classList.toggle("on", arr.includes(i));
    } else {
      const arr = getPath(path); arr[i] = !arr[i]; chip.classList.toggle("on", !!arr[i]);
    }
    save(); if (chip.dataset.rerender) renderTab();
    const m = path.match(/^stores\.(\d+)\.hariOperasi$/); if (m) { const n = document.getElementById("op" + m[1]); if (n) n.innerHTML = opsNote(state.stores[+m[1]]); }
    return;
  }
  const mv = e.target.closest("[data-mv]");
  if (mv) { // pindahkan baris ke atas/bawah (urutan ikut tersimpan saat Simpan)
    const [path, idx, dir] = mv.dataset.mv.split("|"); const arr = getPath(path), i = +idx, j = i + (+dir);
    if (!Array.isArray(arr) || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; save(); renderTab();
    const b = document.querySelector(`[data-mv="${path}|${j}|${dir}"]`) || document.querySelector(`[data-mv="${path}|${j}|${-dir}"]`); if (b) b.focus();
    return;
  }
  const del = e.target.closest("[data-del]");
  if (del) { const [path, idx] = del.dataset.del.split("|"); getPath(path).splice(+idx, 1); save(); renderTab(); return; }
});

/* Alamat otomatis dari koordinat (reverse geocoding OpenStreetMap/Nominatim, maks. 1 permintaan per detik) */
let geoLast = 0; const geoTimers = {};
function fmtAlamat(ad) {
  if (!ad) return "";
  const jalan = ad.road ? ad.road + (ad.house_number ? " No. " + ad.house_number : "") : (ad.commercial || ad.industrial || ad.amenity || ad.neighbourhood || "");
  const parts = [jalan, ad.suburb || ad.village || ad.hamlet, ad.city_district || ad.district || ad.subdistrict || ad.municipality || ad.town || ad.village];
  return parts.filter((x, i, arr) => x && arr.indexOf(x) === i).join(", ");
}
// 98 kota (bukan kabupaten) di Indonesia; OSM kadang menandai ibu kota kabupaten sebagai "city"
const KOTA_ID = new Set("banda aceh,langsa,lhokseumawe,sabang,subulussalam,binjai,gunungsitoli,medan,padangsidimpuan,pematangsiantar,sibolga,tanjungbalai,tebing tinggi,bukittinggi,padang,padang panjang,pariaman,payakumbuh,sawahlunto,solok,dumai,pekanbaru,batam,tanjungpinang,jambi,sungai penuh,bengkulu,lubuklinggau,pagar alam,palembang,prabumulih,pangkalpinang,bandar lampung,metro,cilegon,serang,tangerang,tangerang selatan,jakarta barat,jakarta pusat,jakarta selatan,jakarta timur,jakarta utara,bandung,banjar,bekasi,bogor,cimahi,cirebon,depok,sukabumi,tasikmalaya,magelang,pekalongan,salatiga,semarang,surakarta,solo,tegal,yogyakarta,batu,blitar,kediri,madiun,malang,mojokerto,pasuruan,probolinggo,surabaya,denpasar,bima,mataram,kupang,pontianak,singkawang,palangka raya,banjarbaru,banjarmasin,balikpapan,bontang,samarinda,tarakan,bitung,kotamobagu,manado,tomohon,gorontalo,palu,makassar,palopo,parepare,baubau,kendari,ambon,tual,ternate,tidore kepulauan,jayapura,sorong".split(","));
function fmtKota(ad) {
  if (!ad) return "";
  const pre = (n, p) => /^(kota|kabupaten|kab\.)\s/i.test(n) ? n.replace(/^kab\.\s*/i, "Kabupaten ") : p + " " + n;
  const kab = ad.county || ad.regency, kota = ad.city || ad.town;
  if (kab) return pre(kab, "Kabupaten");
  if (kota) return pre(kota, KOTA_ID.has(kota.toLowerCase().replace(/^kota\s+/, "").trim()) ? "Kota" : "Kabupaten");
  return "";
}
async function reverseGeocode(lat, lng) {
  const wait = 1100 - (Date.now() - geoLast); if (wait > 0) await new Promise(r => setTimeout(r, wait));
  geoLast = Date.now();
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=id&lat=" + lat + "&lon=" + lng);
    if (r.ok) { const j = await r.json(); const s = fmtAlamat(j.address); if (s) return { alamat: s, kota: fmtKota(j.address) }; }
  } catch (e) {}
  try { // cadangan: Photon (Komoot)
    const r = await fetch("https://photon.komoot.io/reverse?lat=" + lat + "&lon=" + lng);
    const p = (await r.json()).features[0].properties;
    const al = [p.street || p.name, p.district || p.locality].filter(Boolean).join(", ");
    return al ? { alamat: al, kota: p.county ? fmtKota({ county: p.county }) : fmtKota({ city: p.city }) } : null;
  } catch (e) { return null; }
}
async function isiAlamat(s, i) {
  if (s.lat == null || s.lng == null) return false;
  let msg = document.getElementById("lm" + i);
  if (msg) { msg.className = "msg"; msg.textContent = "Mencari alamat…"; }
  const lat = s.lat, lng = s.lng;
  const g = await reverseGeocode(lat, lng);
  if (s.lat !== lat || s.lng !== lng) return false; // link sudah diganti lagi
  const al = g && g.alamat;
  if (!al) { if (msg) { msg.className = "msg bad"; msg.textContent = "Koordinat terbaca, alamat tidak ditemukan (isi manual)"; } return false; }
  if (s.alamatAuto !== false || !s.alamat) { s.alamat = al; s.alamatAuto = true; }
  if (g.kota) s.kota = g.kota;
  save();
  i = state.stores.indexOf(s); if (i < 0) return true; // baris bisa bergeser selama menunggu
  msg = document.getElementById("lm" + i);
  const inp = document.querySelector(`[data-k="stores.${i}.alamat"]`); if (inp) { inp.value = s.alamat; inp.title = s.alamat; }
  const kt = document.getElementById("kt" + i); if (kt) { kt.value = s.kota || ""; kt.title = s.kota || ""; }
  if (msg) { msg.className = "msg ok"; msg.textContent = "Koordinat, alamat & kota terisi otomatis"; }
  return true;
}
function onLink(el, v) {
  const i = +el.dataset.link; const s = state.stores[i]; const msg = document.getElementById("lm" + i);
  const r = parseKoordinat(v);
  if (r && r.lat != null) {
    const moved = s.lat !== r.lat || s.lng !== r.lng;
    s.lat = r.lat; s.lng = r.lng;
    if (moved) { // lokasi baru: kosongkan alamat/kota lama supaya tidak menyesatkan bila pencarian gagal
      s.kota = ""; const kt = document.getElementById("kt" + i); if (kt) kt.value = "";
      if (s.alamatAuto !== false) { s.alamat = ""; const ai = document.querySelector(`[data-k="stores.${i}.alamat"]`); if (ai) ai.value = ""; }
    }
    const la = document.getElementById("lat" + i), lo = document.getElementById("lng" + i);
    if (la) la.value = r.lat; if (lo) lo.value = r.lng;
    if (msg) { msg.className = "msg ok"; msg.textContent = "Koordinat terbaca"; }
    clearTimeout(geoTimers[i]); geoTimers[i] = setTimeout(() => isiAlamat(s, i), 700);
  } else if (msg) {
    if (!v) { msg.textContent = ""; }
    else if (r && r.short) { msg.className = "msg bad"; msg.textContent = "Link pendek: buka link, lalu salin URL lengkap dari address bar"; }
    else { msg.className = "msg bad"; msg.textContent = "Koordinat tidak ditemukan di link"; }
  }
}

/* ---------- tab ---------- */
function setTab(t) {
  tab = t;
  document.body.dataset.tab = t;
  document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === t ? "true" : "false"));
  document.querySelectorAll("main > .panel").forEach(p => p.hidden = p.id !== "p-" + t);
  try { localStorage.setItem(LS_KEY + "-tab", t); } catch (e) {}
  renderTab();
  try { if (location.hash.slice(1) !== t) history.replaceState(null, "", "#" + t); } catch (e) {}
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (h && h !== tab && document.getElementById("p-" + h)) setTab(h); });

function renderTab() {
  ({ kendaraan: renderKendaraan, store: renderStore, istirahat: renderIstirahat, parameter: renderParameter, plan: renderPlan, gantt: renderGantt, peta: renderPeta })[tab]();
  if (tab === "parameter" && state.params.titikGudang && !(state.params.jalurGudang || {}).alamat) onGateLink(state.params.titikGudang); // isi alamat untuk link lama
}
function markDirty() {
  const b = document.getElementById("dirtyBanner"); if (b) b.hidden = !planDirty;
}
function dirtyBanner() { return `<div class="banner warn" id="dirtyBanner" ${planDirty ? "" : "hidden"}><b>Data input berubah.</b> Hasil di bawah memakai data lama. <button class="btn sm" type="button" onclick="runPlan();renderTab()">Buat ulang plan</button></div>`; }

/* Parameter: pembagian tugas kendaraan (optimasi mendalam) */
function tugasCard(p) {
  const F = p.fairness;
  const lvl = (k, v) => `<select class="in" data-k="${k}" style="max-width:150px">${[["ringan", "Ringan"], ["sedang", "Sedang"], ["kuat", "Kuat"]].map(([a, b]) => `<option value="${a}" ${v === a ? "selected" : ""}>${b}</option>`).join("")}</select>`;
  return `<div class="card pad" style="display:grid;gap:14px;align-content:start">
      <h3>Pembagian tugas kendaraan</h3>
      <div class="field"><label class="chk"><input type="checkbox" data-k="params.optimasiMendalam" ${p.optimasiMendalam !== false ? "checked" : ""}> <b>Optimasi</b></label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px">Tingkat <select class="in" data-k="params.tingkatOptimasi" style="max-width:150px">${[["rendah", "Rendah"], ["sedang", "Sedang"], ["tinggi", "Tinggi"]].map(([a, b]) => `<option value="${a}" ${(p.tingkatOptimasi || "sedang") === a ? "selected" : ""}>${b}</option>`).join("")}</select></label>
        <p class="hint help">Setelah plan cepat tampil, mesin mencari susunan yang lebih hemat. Aturan tetap dipatuhi. Lama proses: <b>Rendah</b> ±10–20 dtk, <b>Sedang</b> ±20–40 dtk, <b>Tinggi</b> ±40–80 dtk. Data sama = hasil sama.</p></div>
      <div class="field"><label class="chk"><input type="checkbox" data-k="params.ritRapat.aktif" ${p.ritRapat && p.ritRapat.aktif ? "checked" : ""}> <b>Rit rapat</b></label>
        <p class="hint help">Store dalam satu rit diusahakan berdekatan. Jarak antar store di atas batas ini dihindari. Jarak dari/ke gudang tidak dihitung.</p>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px">Batas <input class="in num" type="number" min="1" step="0.5" data-t="num" data-k="params.ritRapat.km" value="${(p.ritRapat && p.ritRapat.km) || 5}" style="max-width:80px"> km antar store</label></div>
      <div class="field"><label class="chk"><input type="checkbox" data-k="params.fairness.aktif" ${F.aktif ? "checked" : ""}> <b>Fairness</b></label>
        <p class="hint help">Tugas dibagi merata antar kendaraan dan antar shift. Total km bisa sedikit naik.</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin-top:6px">
          <label style="display:flex;gap:8px;align-items:center">Tingkat ${lvl("params.fairness.tingkat", F.tingkat || "sedang")}</label>
          <label class="chk"><input type="checkbox" data-k="params.fairness.jam" ${F.jam !== false ? "checked" : ""}> Waktu (jam kerja)</label>
          <label class="chk"><input type="checkbox" data-k="params.fairness.km" ${F.km !== false ? "checked" : ""}> Jarak (km)</label>
          <label class="chk"><input type="checkbox" data-k="params.fairness.toko" ${F.toko !== false ? "checked" : ""}> Jumlah tugas (store)</label>
          <label class="chk"><input type="checkbox" data-k="params.fairness.antarShift" ${F.antarShift !== false ? "checked" : ""}> Merata antar shift</label>
          <label class="chk"><input type="checkbox" data-k="params.fairness.muatan" ${F.muatan !== false ? "checked" : ""}> Muatan antar shift</label>
        </div>
        <p class="hint help">Antar shift dibandingkan per hari (hari pembersihan tidak dihitung untuk shift 1). Kapasitas dan jam kerja tetap dipatuhi.</p></div>
    </div>`;
}

/* Ringkasan kecepatan efektif (Parameter) */
function kecInfo(p) {
  const v = +p.kecepatan > 0 ? +p.kecepatan : 40, L = p.lalin || {}, f = x => fmtNum(v / (+x > 0 ? +x : 1));
  const own = state.vehicles.filter(x => x.aktif !== false && +x.kecepatan > 0);
  return `Efektif: dalam kota ±${f(L.fDalamKota)} km/jam, antar kota ±${f(L.fAntarKota)} km/jam.` + (own.length ? " Kecepatan sendiri: " + own.map(x => esc((x.jenis || "") + (x.plat ? " " + x.plat : "")) + " " + fmtNum(+x.kecepatan)).join(", ") + " km/jam." : "");
}

/* ---------- 1. Kendaraan ---------- */
/* Hari aktif distribusi per kendaraan: dropdown centang (tidak diisi = semua hari) */
function hariAktifLabel(v) { if (!Array.isArray(v.hariAktif)) return "Semua hari"; const on = v.hariAktif.filter(d => state.params.hari[d]); return on.length ? on.map(d => HARI3[d]).join(", ") : "Tidak ada hari"; }
function hariAktifCell(v, i, open) {
  const A = Array.isArray(v.hariAktif) ? v.hariAktif : null, lbl = hariAktifLabel(v);
  const opt = (d) => `<label class="akopt" ${state.params.hari[d] ? "" : 'style="opacity:.5" title="Bukan hari distribusi (atur di tab Parameter)"'}><input type="checkbox" data-hakt="${i}|${d}" ${!A || A.includes(d) ? "checked" : ""} ${state.params.hari[d] ? "" : "disabled"}> ${HARI[d]}</label>`;
  return `<details class="akdd" ${open ? "open" : ""}><summary class="in" title="${esc(lbl)}" ${lbl === "Tidak ada hari" ? 'style="color:var(--bad)"' : ""}>${esc(lbl)}</summary><div class="akpanel"><label class="akopt"><input type="checkbox" data-hakt="${i}|*" ${!A ? "checked" : ""}> Semua hari</label>${HARI.map((h, d) => opt(d)).join("")}<div class="hint help" style="margin-top:4px">Kendaraan hanya dijadwalkan di hari yang dicentang.</div></div></details>`;
}
document.addEventListener("change", e => {
  const b = e.target.closest && e.target.closest("[data-hakt]"); if (!b) return;
  const k = b.dataset.hakt.indexOf("|"), i = +b.dataset.hakt.slice(0, k), d = b.dataset.hakt.slice(k + 1), v = state.vehicles[i]; if (!v) return;
  if (d === "*") { if (b.checked) delete v.hariAktif; else v.hariAktif = []; }
  else { const A = Array.isArray(v.hariAktif) ? v.hariAktif.slice() : [0, 1, 2, 3, 4, 5, 6], n = +d, at = A.indexOf(n); if (at >= 0) A.splice(at, 1); else A.push(n); A.sort((a, b) => a - b); if (A.length === 7) delete v.hariAktif; else v.hariAktif = A; }
  save(); const cell = b.closest("td"); if (cell) { cell.innerHTML = hariAktifCell(v, i, true); const dd = cell.querySelector("details"); if (dd) placeAkses(dd); }
});
function renderKendaraan() {
  const el = $("#p-kendaraan");
  const rows = state.vehicles.map((v, i) => `<tr>
    <td><input type="checkbox" data-k="vehicles.${i}.aktif" ${v.aktif !== false ? "checked" : ""} aria-label="Aktif"></td>
    <td><input class="in" list="jenisList" data-k="vehicles.${i}.jenis" value="${esc(v.jenis)}" style="min-width:130px"></td>
    <td><input class="in mono" data-k="vehicles.${i}.plat" value="${esc(v.plat)}" style="min-width:110px"></td>
    <td><input class="in num" type="number" min="0" step="5" data-t="num" data-k="vehicles.${i}.kapasitasKg" data-ton="vt${i}" value="${v.kapasitasKg ?? ""}" style="min-width:90px"><span class="sub" id="vt${i}">${ton(v.kapasitasKg)}</span></td>
    <td><input class="in num" type="number" min="1" step="1" data-t="num" data-k="vehicles.${i}.kecepatan" value="${v.kecepatan ?? ""}" placeholder="${fmtNum(+state.params.kecepatan || 40)}" title="Kosong = ikut Parameter" style="min-width:70px"></td>
    <td><input class="in num" type="number" min="1" max="4" step="1" data-t="num" data-k="vehicles.${i}.maksShift" value="${v.maksShift ?? 1}" style="min-width:60px"></td>
    <td><input class="in num" type="number" min="1" max="20" step="1" data-t="num" data-k="vehicles.${i}.maksRitShift" value="${v.maksRitShift ?? ""}" placeholder="10" title="Rit per shift. Kosong = sampai 10 rit selama masih dalam jam shift" style="min-width:60px"></td>
    <td><input class="in num" type="number" min="0" step="1" data-t="num" data-k="vehicles.${i}.maksKmRit" value="${v.maksKmRit ?? ""}" placeholder="bebas" style="min-width:80px"></td>
    <td><input class="in num" type="number" min="0" step="1" data-t="num" data-k="vehicles.${i}.maksRadiusKm" value="${v.maksRadiusKm ?? ""}" placeholder="bebas" style="min-width:80px"></td>
    <td>${hariAktifCell(v, i)}</td>
    <td><div class="mvbtns"><button class="btn icon sm" type="button" data-mv="vehicles|${i}|-1" aria-label="Pindah ke atas" title="Pindah ke atas" ${i === 0 ? "disabled" : ""}>▲</button><button class="btn icon sm" type="button" data-mv="vehicles|${i}|1" aria-label="Pindah ke bawah" title="Pindah ke bawah" ${i === state.vehicles.length - 1 ? "disabled" : ""}>▼</button><button class="btn icon" type="button" data-del="vehicles|${i}" aria-label="Hapus">✕</button></div></td></tr>`).join("");
  const totCap = state.vehicles.filter(v => v.aktif !== false).reduce((a, v) => a + (+v.kapasitasKg || 0), 0);
  el.innerHTML = `<div class="head"><div><h2>1 · Data Motor</h2><p class="help"><b>Maks shift/hari</b> = jumlah shift kerja per hari. <b>Maks rit/shift</b> = berapa kali motor boleh kembali ke gudang lalu berangkat lagi dalam satu shift (kosong = sampai 10 rit, selama masih dalam jam shift). <b>Maks km/rit</b> dan <b>Maks radius</b> membatasi jarak rute; kosong = bebas. <b>Hari aktif</b> = hari unit boleh dijadwalkan. Kapasitas diisi dalam kg (motor box umumnya 80–150 kg, motor roda tiga 300–500 kg).</p></div>
    <button class="btn" type="button" id="addV">＋ Tambah motor</button></div>
    <div class="card tbl-wrap lock"><table>
    <thead><tr><th>Aktif</th><th>Jenis motor</th><th>Nomor plat</th><th class="num">Kapasitas (kg)</th><th class="num">Kecepatan (km/jam)</th><th class="num">Maks shift/hari</th><th class="num" title="Sesudah kembali ke gudang, motor langsung membawa rit berikutnya di shift yang sama selama masih dalam jam shift">Maks rit/shift</th><th class="num" title="Total km pulang-pergi per rit. Kosong = bebas">Maks km/rit</th><th class="num" title="Maks jarak jalan store dari gudang. Kosong = bebas">Maks radius (km)</th><th title="Hari kendaraan boleh dijadwalkan">Hari aktif distribusi</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="11" class="empty">Belum ada motor. Klik "Tambah motor".</td></tr>`}</tbody></table></div>
    <p class="hint">Total kapasitas motor aktif: <b>${fmtNum(totCap)} kg${tonSub(totCap) ? " (" + tonSub(totCap) + ")" : ""}</b> per rit.</p>
    <datalist id="jenisList">${JENIS.map(j => `<option value="${j}">`).join("")}</datalist>`;
  $("#addV").onclick = () => { state.vehicles.push({ id: uid("v"), aktif: true, jenis: "Motor Box", plat: "", kapasitasKg: 120, maksShift: 1, bbm: "Bensin" }); save(); renderKendaraan(); };
}

/* ---------- 2. Store ---------- */
const PERIODE_VAL = { 2: 0.5, 3: 0.33333, 4: 0.25, 5: 0.2 };
function frekText(s) { const N = periodeOf(s); if (N > 1) return "1x " + N + " minggu"; const f = Math.round(+s.frek || 0); return f > 0 ? f + "x seminggu" : "Tidak dikirim"; }
function parseFrek(txt) { // "2x seminggu", "1x 2 minggu", "1x/3 minggu", "4 mingguan", "Tidak dikirim"
  const t = String(txt || "").toLowerCase().trim();
  if (/tidak/.test(t)) return 0;
  let m = t.match(/(?:1\s*x\s*[/ ]?\s*)?(?:per|tiap|setiap)?\s*([2-5])\s*(?:minggu|mgg|pekan)/); if (m && !/seminggu/.test(t)) return PERIODE_VAL[+m[1]];
  m = t.match(/(\d+)/); return m ? Math.max(0, Math.min(7, parseInt(m[1]))) : 0;
}
function frekOptions(v) {
  const D = state.params.hari.filter(Boolean).length, N = periodeOf({ frek: v }); v = N > 1 ? -1 : Math.round(+v || 0);
  let h = `<option value="0" ${v === 0 ? "selected" : ""}>Tidak dikirim</option>`;
  for (let n = 1; n <= 7; n++) h += `<option value="${n}" ${v === n ? "selected" : ""}>${n}x seminggu${n === D ? " (tiap hari)" : n > D ? " – melebihi hari kerja" : ""}</option>`;
  for (let k = 2; k <= 5; k++) h += `<option value="${PERIODE_VAL[k]}" ${N === k ? "selected" : ""}>1x ${k} minggu</option>`;
  return h;
}
function mingguSel(s, i) { // minggu kirim untuk store 1x per 2–5 minggu
  const N = periodeOf(s); if (N < 2) return "";
  const auto = weekCache.meta && weekCache.meta.off[s.id] != null ? " (" + (weekCache.meta.off[s.id] + 1) + ")" : "";
  return `<div class="row" style="gap:6px;margin-top:4px"><span class="hint">Minggu ke</span><select class="in" data-k="stores.${i}.mingguKe" data-t="num" style="max-width:110px" title="Minggu kirim pertama dalam siklus ${N} minggu"><option value="" ${!s.mingguKe ? "selected" : ""}>Otomatis${auto}</option>${Array.from({ length: N }, (_, k) => `<option value="${k + 1}" ${+s.mingguKe === k + 1 ? "selected" : ""}>${k + 1}</option>`).join("")}</select></div>`;
}
function opsNote(s) {
  const n = (s.hariOperasi || []).filter(d => state.params.hari[d]).length, f = Math.round(+s.frek || 0);
  if (!n) return '<span class="bad">Tidak ada hari aktif: store tidak diantar</span>';
  if (f > n) return `<span class="bad">Frekuensi ${f}x &gt; ${n} hari aktif, dibatasi ${n}x</span>`;
  return "";
}
function jadwalCell(s) {
  if (!plan || plan.error || !plan.trips) return '<span class="off">klik Buat Plan</span>';
  if (planWeeks && planWeeks.length > 1) { // tampilkan per minggu
    const parts = []; let miss = 0;
    planWeeks.forEach((P, w) => { if (!P || P.error) return; const ds = [...new Set(P.trips.filter(t => t.stops.some(x => x.store.id === s.id)).map(t => t.day))].sort((a, b) => a - b); miss += P.unserved.filter(u => u.store.id === s.id).length; if (ds.length) parts.push("M" + (w + 1) + ": " + ds.map(d => HARI3[d]).join(", ")); });
    if (!parts.length && !miss) return '<span class="off">–</span>';
    const txt = periodeOf(s) > 1 ? parts.join(" · ") : (parts.length === planWeeks.length && new Set(parts.map(x => x.split(": ")[1])).size === 1 ? "Tiap minggu: " + parts[0].split(": ")[1] : parts.join(" · "));
    return `<span title="${esc(parts.join("\n"))}">${esc(txt)}</span>` + (miss ? ` <span class="pill bad">${miss} tak terlayani</span>` : "");
  }
  const ds = [...new Set(plan.trips.filter(t => t.stops.some(x => x.store.id === s.id)).map(t => t.day))].sort((a, b) => a - b);
  const miss = plan.unserved.filter(u => u.store.id === s.id).length;
  if (!ds.length && !miss) return '<span class="off">–</span>';
  return ds.map(d => HARI3[d]).join(", ") + (miss ? ` <span class="pill bad">${miss} tak terlayani</span>` : "");
}

/* Akses kendaraan per store: daftar jenis kendaraan yang boleh melayani; tidak ada = Semua.
   Pilihan diambil otomatis dari jenis kendaraan di tab Kendaraan. */
function aksesList(v) {
  if (v == null) return [];
  const a = Array.isArray(v) ? v : String(v).split(/[,;/]+/);
  const out = []; a.map(x => String(x ?? "").trim()).filter(x => x && !/^(semua|all|-)$/i.test(x)).forEach(x => { if (!out.some(y => normJenis(y) === normJenis(x))) out.push(x); });
  return out;
}
function jenisKendaraan() { const out = []; state.vehicles.forEach(v => { const j = String(v.jenis || "").trim(); if (j && !out.some(y => normJenis(y) === normJenis(j))) out.push(j); }); return out; }
function aksesCell(s, i, open) {
  const J = jenisKendaraan(), A = Array.isArray(s.akses) ? s.akses : [];
  const extra = A.filter(a => !J.some(j => normJenis(j) === normJenis(a)));
  const on = j => A.some(a => normJenis(a) === normJenis(j));
  const lbl = A.length ? A.join(", ") : "Semua";
  const opt = (j, chk, warn) => `<label class="akopt"><input type="checkbox" data-akses="${i}|${esc(j)}" ${chk ? "checked" : ""}> ${esc(j === "*" ? "Semua" : j)}${warn ? ' <span class="pill bad" title="Jenis ini tidak ada di tab Kendaraan">tidak ada</span>' : ""}</label>`;
  return `<details class="akdd" ${open ? "open" : ""}><summary class="in" title="${esc(lbl)}">${esc(lbl)}</summary><div class="akpanel">${opt("*", !A.length)}${J.map(j => opt(j, on(j))).join("")}${extra.map(j => opt(j, true, true)).join("")}<div class="hint help" style="margin-top:4px">Centang satu atau lebih jenis kendaraan.</div></div></details>`;
}
function placeAkses(d) { const p = d.querySelector(".akpanel"), r = d.querySelector("summary").getBoundingClientRect(); if (!p) return; p.style.left = Math.max(8, Math.min(r.left, innerWidth - 240)) + "px"; const h = p.offsetHeight || 160; p.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px"; }
document.addEventListener("toggle", e => { const d = e.target; if (!d.classList || !d.classList.contains("akdd") || !d.open) return; document.querySelectorAll("details.akdd[open]").forEach(x => { if (x !== d) x.open = false; }); placeAkses(d); }, true);
document.addEventListener("click", e => { if (!e.target.closest("details.akdd")) document.querySelectorAll("details.akdd[open]").forEach(x => x.open = false); });
document.addEventListener("scroll", () => document.querySelectorAll("details.akdd[open]").forEach(x => x.open = false), true);
document.addEventListener("change", e => {
  const b = e.target.closest && e.target.closest("[data-akses]"); if (!b) return;
  const k = b.dataset.akses.indexOf("|"), i = +b.dataset.akses.slice(0, k), j = b.dataset.akses.slice(k + 1), s = state.stores[i]; if (!s) return;
  if (j === "*") delete s.akses;
  else { const A = aksesList(s.akses), at = A.findIndex(a => normJenis(a) === normJenis(j)); if (at >= 0) A.splice(at, 1); else A.push(j); if (A.length) s.akses = A; else delete s.akses; }
  save(); const cell = b.closest("td"); if (cell) { cell.innerHTML = aksesCell(s, i, true); const d = cell.querySelector("details"); if (d) placeAkses(d); }
});

let storeFilter = "";
function renderStore() {
  try { weekCache.meta = weekMeta(state); } catch (e) {}
  const el = $("#p-store");
  const f = storeFilter.toLowerCase();
  const list = state.stores.map((s, i) => [s, i]).filter(([s]) => !f || (s.nama || "").toLowerCase().includes(f) || (s.alamat || "").toLowerCase().includes(f) || (s.kota || "").toLowerCase().includes(f));
  const rows = list.map(([s, i], n) => {
    const origin = s.antaran === "Origin";
    return `<tr>
    <td class="num no">${n + 1}</td>
    <td><input type="checkbox" data-k="stores.${i}.aktif" ${s.aktif !== false ? "checked" : ""} aria-label="Aktif"></td>
    <td><input class="in" data-k="stores.${i}.nama" value="${esc(s.nama)}" style="min-width:190px"></td>
    <td><input class="in" data-k="stores.${i}.alamat" data-alamat="${i}" value="${esc(s.alamat)}" title="${esc(s.alamat || "")}" placeholder="Terisi otomatis dari link" style="min-width:240px"></td>
    <td><input class="in auto" id="kt${i}" data-k="stores.${i}.kota" value="${esc(s.kota || "")}" title="${esc(s.kota || "Terisi otomatis dari link titik maps")}" placeholder="Otomatis" readonly tabindex="-1" style="min-width:150px"></td>
    <td><input class="in mono" data-k="stores.${i}.link" data-link="${i}" value="${esc(s.link)}" placeholder="Tempel link Google Maps" style="min-width:200px"><div class="msg" id="lm${i}"></div></td>
    <td><input class="in num auto" id="lat${i}" type="number" step="any" data-t="num" data-k="stores.${i}.lat" value="${s.lat ?? ""}" readonly tabindex="-1" title="Terisi otomatis dari link titik maps" style="min-width:118px"></td>
    <td><input class="in num auto" id="lng${i}" type="number" step="any" data-t="num" data-k="stores.${i}.lng" value="${s.lng ?? ""}" readonly tabindex="-1" title="Terisi otomatis dari link titik maps" style="min-width:128px"></td>
    <td><input class="in mono" type="time" data-k="stores.${i}.buka" value="${esc(s.buka)}" style="min-width:86px"></td>
    <td><input class="in mono" type="time" data-k="stores.${i}.tutup" value="${esc(s.tutup)}" style="min-width:86px"></td>
    <td><input class="in num" type="number" min="0" step="any" data-t="num" data-k="stores.${i}.beratKg" data-ton="st${i}" value="${s.beratKg ?? ""}" ${origin ? "disabled" : ""} style="min-width:80px"><span class="sub" id="st${i}">${origin ? "" : ton(s.beratKg)}</span></td>
    <td>${origin ? '<span class="off">–</span>' : `<select class="in" data-k="stores.${i}.frek" data-t="num" data-rerender="1" style="min-width:150px">${frekOptions(s.frek)}</select>${mingguSel(s, i)}`}</td>
    <td class="mono" style="white-space:nowrap">${origin ? "" : s.antaran === "Ekspedisi" && !adaEks(state) ? '<span class="pill">Ekspedisi</span>' : jadwalCell(s)}</td>
    <td><select class="in" data-k="stores.${i}.antaran" data-rerender="1" style="min-width:110px" title="Ekspedisi = diantar kendaraan berjenis Ekspedisi (bila ada); tanpa kendaraan ekspedisi, tidak masuk plan">${["Tujuan", "Ekspedisi", "Origin"].map(o => `<option ${(s.antaran || "Tujuan") === o ? "selected" : ""}>${o}</option>`).join("")}</select></td>
    <td><select class="in" data-k="stores.${i}.loading" ${origin ? "disabled" : ""} style="min-width:150px"><option value="Menurunkan" ${s.loading !== "Menaikkan" ? "selected" : ""}>Menurunkan barang</option><option value="Menaikkan" ${s.loading === "Menaikkan" ? "selected" : ""}>Menaikkan barang</option></select></td>
    <td>${origin ? '<span class="off">gudang</span>' : `<div class="days">${HARI3.map((h, d) => `<button type="button" class="dchip ${s.hariOperasi.includes(d) ? "on" : ""}" data-mode="list" data-chip="stores.${i}.hariOperasi|${d}" title="${HARI[d]}${state.params.hari[d] ? "" : " (bukan hari distribusi)"}" ${state.params.hari[d] ? "" : "disabled"}>${h}</button>`).join("")}</div><div class="msg" id="op${i}">${opsNote(s)}</div>`}</td>
    <td>${origin ? '<span class="off">–</span>' : `<select class="in" data-k="stores.${i}.prioritas" style="min-width:96px" title="Bila armada kurang, prioritas Tinggi dilayani dulu">${["Tinggi", "Normal", "Rendah"].map(o => `<option ${(s.prioritas || "Normal") === o ? "selected" : ""}>${o}</option>`).join("")}</select>`}</td>
    <td>${origin ? '<span class="off">–</span>' : aksesCell(s, i)}</td>
    <td><div class="mvbtns"><button class="btn icon sm" type="button" data-mv="stores|${i}|-1" aria-label="Pindah ke atas" title="Pindah ke atas" ${i === 0 ? "disabled" : ""}>▲</button><button class="btn icon sm" type="button" data-mv="stores|${i}|1" aria-label="Pindah ke bawah" title="Pindah ke bawah" ${i === state.stores.length - 1 ? "disabled" : ""}>▼</button><button class="btn icon" type="button" data-del="stores|${i}" aria-label="Hapus">✕</button></div></td></tr>`;
  }).join("");
  const act = state.stores.filter(s => s.aktif !== false && s.antaran !== "Origin" && s.antaran !== "Ekspedisi");
  const wk = act.reduce((a, s) => a + (+s.beratKg || 0) * (+s.frek || 0), 0);
  const nOrigin = state.stores.filter(s => s.aktif !== false && s.antaran === "Origin").length;
  el.innerHTML = `<div class="head"><div><h2>2 · Data Store</h2><p class="help">Tempel link Google Maps, alamat dan koordinat terisi otomatis. Baris <b>Origin</b> = gudang.</p><details class="help"><summary>Petunjuk kolom</summary><b>Menaikkan barang</b> (mis. PRODUKSI) selalu titik terakhir rit. <b>Frekuensi</b> = berapa kali dikirim; hari dan minggu kirim dibagi rata otomatis (minggu bisa dikunci di "Minggu ke"). <b>Hari beroperasi</b> = hari store menerima kiriman (hitam = aktif). <b>Akses kendaraan</b> = jenis kendaraan yang boleh masuk. <b>Prioritas</b> Tinggi dilayani dulu bila armada kurang.</details></div>
    <input class="in" id="storeSearch" placeholder="Cari store…" value="${esc(storeFilter)}" style="max-width:200px;padding:9px">
    <button class="btn" type="button" id="geoAll" title="Isi alamat semua store dari koordinatnya">⟳ Isi alamat otomatis</button>
    </div>
    <div class="addways">
      <div class="card way"><div><b>Cara 1 · Manual</b><span class="hint help">Isi nama dan tempel link Maps.</span></div><button class="btn primary" type="button" id="addS">＋ Tambah store</button></div>
      <div class="card way"><div><b>Cara 2 · Upload Excel</b><span class="hint help">Nama sama diperbarui, nama baru ditambah.</span>${lastImport ? `<span class="imp ok">✓ ${esc(lastImport)}</span>` : ""}</div><div class="btns"><button class="btn" type="button" id="dlS">⤓ Unduh data store</button><button class="btn" type="button" id="tplS">⤓ Unduh template</button><button class="btn primary" type="button" id="upS">⤒ Upload Excel</button></div></div>
    </div>
    ${nOrigin === 0 ? `<div class="banner bad"><b>Belum ada Origin.</b> Tandai gudang dengan Jenis Antaran "Origin".</div>` : nOrigin > 1 ? `<div class="banner warn">Ada ${nOrigin} titik Origin aktif. Yang dipakai hanya yang paling atas.</div>` : ""}
    <div class="card tbl-wrap lock pin3"><table>
    <thead><tr><th class="num" title="Nomor urut baris yang tampil">No</th><th>Aktif</th><th>Nama store</th><th>Alamat</th><th>Kota/Kabupaten</th><th>Link titik Maps</th><th class="num">Latitude</th><th class="num">Longitude</th><th>Buka</th><th>Tutup</th><th class="num">Berat (kg)</th><th>Frekuensi kirim</th><th title="Hari kirim yang dibentuk otomatis saat Buat Plan">Jadwal hasil plan</th><th>Antaran</th><th>Jenis loading</th><th title="Hari store menerima kiriman">Hari beroperasi</th><th title="Bila armada kurang, prioritas Tinggi dilayani dulu">Prioritas</th><th title="Jenis kendaraan yang boleh melayani store ini">Akses kendaraan</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="19" class="empty">Tidak ada store.</td></tr>`}</tbody></table></div>
    <p class="hint">${act.length} store tujuan aktif · total muatan per minggu <b>${fmtNum(wk)} kg${tonSub(wk) ? " (" + tonSub(wk) + ")" : ""}</b>. Link pendek (maps.app.goo.gl) tidak terbaca: buka dulu, lalu salin URL lengkapnya.</p>`;
  $("#tplS").onclick = storeTemplate;
  $("#dlS").onclick = storeDownload;
  $("#upS").onclick = () => { if (typeof XLSX === "undefined") return toast("Library Excel gagal dimuat."); $("#fileStore").click(); };
  $("#addS").onclick = () => { state.stores.push({ id: uid("s"), aktif: true, nama: "Store baru", alamat: "", link: "", lat: null, lng: null, buka: "08:00", tutup: "21:00", beratKg: 500, frek: 1, antaran: "Tujuan", loading: "Menurunkan", hariOperasi: [0, 1, 2, 3, 4, 5, 6] }); storeFilter = ""; save(); renderStore(); };
  $("#geoAll").onclick = async () => {
    const b = $("#geoAll"); if (b.disabled) return;
    const todo = state.stores.map((s, i) => [s, i]).filter(([s]) => s.lat != null && s.lng != null && (!s.alamat || !s.kota || s.alamatAuto !== false));
    if (!todo.length) { toast("Tidak ada store yang perlu diisi alamatnya"); return; }
    b.disabled = true; let ok = 0, n = 0;
    for (const [s, i] of todo) { n++; b.textContent = "Mengisi alamat " + n + "/" + todo.length + "…"; if (await isiAlamat(s, i)) ok++; }
    b.disabled = false; b.textContent = "⟳ Isi alamat otomatis"; toast(ok + " dari " + todo.length + " alamat terisi");
  };
  const ss = $("#storeSearch"); ss.oninput = () => { storeFilter = ss.value; const pos = ss.selectionStart; renderStore(); const n = $("#storeSearch"); n.focus(); n.setSelectionRange(pos, pos); };
}

/* ---------- 3. Istirahat ---------- */
function rangeBad(r) { const a = toMin(r.mulai), b = toMin(r.selesai); return a != null && b != null && b <= a ? "Jam selesai harus setelah jam mulai (baris ini diabaikan)." : ""; }
function renderIstirahat() {
  const el = $("#p-istirahat");
  const cards = HARI.map((h, d) => {
    const rows = state.breaks[d].map((b, i) => `<div class="brow"><input class="in mono" type="time" data-k="breaks.${d}.${i}.mulai" value="${esc(b.mulai)}"><span class="hint">s/d</span><input class="in mono" type="time" data-k="breaks.${d}.${i}.selesai" value="${esc(b.selesai)}"><button class="btn icon" type="button" data-del="breaks.${d}|${i}" aria-label="Hapus">✕</button><span class="msg bad" id="bm${d}_${i}" style="grid-column:1/-1">${rangeBad(b)}</span></div>`).join("");
    return `<div class="card daycard ${state.params.hari[d] ? "" : "off"}"><div class="hrow"><span class="dot" style="background:var(--d${d})"></span><h3>${h}</h3>${state.params.hari[d] ? "" : '<span class="pill">libur</span>'}</div>
      ${rows || '<span class="off">Tanpa jam istirahat</span>'}
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" type="button" data-addb="${d}">＋ Tambah istirahat</button><button class="btn sm ghost" type="button" data-copyb="${d}">Salin ke semua hari</button></div></div>`;
  }).join("");
  el.innerHTML = `<div class="head"><div><h2>3 · Hari Distribusi &amp; Jam Istirahat</h2><p class="help">Saat istirahat semua kegiatan berhenti, lalu dilanjutkan. Jam istirahat bisa beda tiap hari.</p></div></div>
    <div class="card pad" style="display:grid;gap:14px;align-content:start">
      <h3>Hari distribusi</h3>
      <div class="days" style="flex-wrap:wrap;gap:6px">${HARI.map((h, d) => `<button type="button" class="dchip big ${state.params.hari[d] ? "on" : ""}" data-chip="params.hari|${d}" data-rerender="1">${h}</button>`).join("")}</div>
      <span class="hint help">Hari yang tidak dipilih = libur.</span>
    </div>
    <div class="grid3">${cards}</div>`;
  el.querySelectorAll("[data-addb]").forEach(b => b.onclick = () => { const arr = state.breaks[+b.dataset.addb]; const last = arr.reduce((m, x) => Math.max(m, toMin(x.selesai) ?? 0), 0); const st = arr.length ? Math.min(last + 60, 23 * 60) : 720; arr.push({ mulai: fmtJam(st), selesai: fmtJam(Math.min(st + 30, 1439)) }); save(); renderIstirahat(); });
  el.querySelectorAll("[data-copyb]").forEach(b => b.onclick = () => { const src = state.breaks[+b.dataset.copyb]; for (let d = 0; d < 7; d++) state.breaks[d] = clone(src); save(); renderIstirahat(); toast("Jam istirahat " + HARI[+b.dataset.copyb] + " disalin ke semua hari"); });
}

/* ---------- 4. Parameter ---------- */
function renderParameter() {
  const el = $("#p-parameter"), p = state.params, L = p.lalin;
  const acts = p.aktivitas.map((a, i) => `<tr>
    <td><input class="in" data-k="params.aktivitas.${i}.nama" value="${esc(a.nama)}" style="min-width:190px"></td>
    <td><input class="in num" type="number" min="0" step="5" data-t="num" data-k="params.aktivitas.${i}.durasi" value="${a.durasi ?? ""}" style="min-width:70px"></td>
    <td><div class="days">${HARI3.map((h, d) => `<button type="button" class="dchip ${a.hari[d] ? "on" : ""}" data-chip="params.aktivitas.${i}.hari|${d}" title="${HARI[d]}">${h}</button>`).join("")}</div></td>
    <td><select class="in" data-k="params.aktivitas.${i}.waktu" data-rerender="1" style="min-width:170px"><option value="sebelum" ${a.waktu !== "setelah" ? "selected" : ""}>Sebelum berangkat</option><option value="setelah" ${a.waktu === "setelah" ? "selected" : ""}>Setelah kembali ke gudang</option></select></td>
    <td><select class="in" data-k="params.aktivitas.${i}.berlaku" style="min-width:120px"><option value="semua" ${a.berlaku !== "shift1" ? "selected" : ""}>Setiap shift</option><option value="shift1" ${a.berlaku === "shift1" ? "selected" : ""}>Shift 1 saja</option></select></td>
    <td style="text-align:center"><input type="checkbox" data-k="params.aktivitas.${i}.dihitung" ${a.dihitung ? "checked" : ""} aria-label="Masuk jam shift"></td>
    <td><button class="btn icon" type="button" data-del="params.aktivitas|${i}" aria-label="Hapus">✕</button></td></tr>`).join("");
  const peaks = L.jamSibuk.map((j, i) => `<div class="brow" style="grid-template-columns:1fr auto 1fr 80px auto"><input class="in mono" type="time" data-k="params.lalin.jamSibuk.${i}.mulai" value="${esc(j.mulai)}"><span class="hint">s/d</span><input class="in mono" type="time" data-k="params.lalin.jamSibuk.${i}.selesai" value="${esc(j.selesai)}"><input class="in num" type="number" step="0.05" min="1" data-t="num" data-k="params.lalin.jamSibuk.${i}.faktor" value="${j.faktor}" title="Faktor pengali waktu"><button class="btn icon" type="button" data-del="params.lalin.jamSibuk|${i}" aria-label="Hapus">✕</button><span class="msg bad" id="pk${i}" style="grid-column:1/-1">${rangeBad(j)}</span></div>`).join("");
  const num = (k, v, step = "0.05", extra = "") => `<input class="in num" type="number" step="${step}" data-t="num" data-k="${k}" value="${v ?? ""}" ${extra}>`;
  el.innerHTML = `<div class="head"><div><h2>4 · Parameter</h2><p class="help">Aturan shift, aktivitas, dan bongkar/muat.</p></div></div>
  <div class="grid2">
    ${tugasCard(p)}
    <div class="card pad" style="display:grid;gap:14px;align-content:start">
      <h3>Shift &amp; waktu</h3>
      <div class="field"><label for="pShift">Jam kerja per shift (termasuk loading &amp; istirahat)</label><div class="row"><input id="pShift" class="in num" type="number" min="1" max="16" step="0.5" data-t="num" data-k="params.jamShift" value="${p.jamShift}" style="max-width:110px"><span>jam</span></div><span class="hint help">Dari aktivitas pertama yang masuk jam shift sampai kembali ke gudang.</span></div>
      <div class="field"><label for="pKec">Kecepatan rata-rata kendaraan</label><div class="row"><input id="pKec" class="in num" type="number" min="5" max="120" step="1" data-t="num" data-k="params.kecepatan" value="${p.kecepatan ?? ""}" style="max-width:110px"><span>km/jam</span></div><span class="hint" id="kecInfo">${kecInfo(p)}</span><span class="hint help">Dipakai semua kendaraan, kecuali yang punya kecepatan sendiri di tab Kendaraan. Waktu tempuh = jarak ÷ kecepatan × faktor macet.</span></div>
      <div class="field"><label for="pMulai">Jam mulai aktivitas</label><input id="pMulai" class="in mono" type="time" data-k="params.jamMulai" value="${esc(p.jamMulai)}" style="max-width:130px"></div>
      <div class="field" ${p.aktivitas.some(a => a.waktu === "setelah") ? "" : "hidden"}><label for="pHari1">Hari distribusi pertama dalam minggu (untuk aktivitas "setelah kembali")</label><select id="pHari1" class="in" data-k="params.loadingHariPertama" style="max-width:480px"><option value="malam" ${p.loadingHariPertama !== "pagi" ? "selected" : ""}>Disiapkan di akhir hari terakhir minggu lalu (mis. Sabtu sore)</option><option value="pagi" ${p.loadingHariPertama === "pagi" ? "selected" : ""}>Dilakukan pagi hari, sebelum berangkat</option></select><span class="hint help">Pilih pagi bila hari terakhir (mis. Sabtu) tidak perlu loading sore.</span></div>
      <div class="field"><label for="pRasio">Rasio waktu loading/unloading store</label><div class="row"><input id="pRasio" class="in num" type="number" min="1" step="1" data-t="num" data-k="params.rasioKgMenit" value="${p.rasioKgMenit}" style="max-width:110px"><span>kg per menit</span></div><span class="hint help">Bongkar/muat di store. Contoh: 900 kg ÷ ${p.rasioKgMenit || 30} = ${fmtNum(900 / (p.rasioKgMenit || 30))} menit.</span></div>
      <div class="field"><label for="pRasioG">Rasio waktu loading/unloading gudang</label><div class="row"><input id="pRasioG" class="in num" type="number" min="1" step="1" data-t="num" data-k="params.rasioGudangKgMenit" value="${p.rasioGudangKgMenit}" style="max-width:110px"><span>kg per menit</span></div><span class="hint help">Naikkan barang sebelum berangkat dan turunkan barang (mis. PRODUKSI) setelah pulang. Contoh: 900 kg ÷ ${p.rasioGudangKgMenit || 30} = ${fmtNum(900 / (p.rasioGudangKgMenit || 30))} menit.</span></div>
    </div>
  </div>
  <div class="card pad" style="display:grid;gap:12px">
    <div class="head"><div><h3>Jalur keluar/masuk gudang</h3></div></div>
    <div class="field">
      <div class="gategrid">
        <div><span class="hint">Link titik Maps</span><input class="in" data-k="params.titikGudang" value="${esc(p.titikGudang || "")}" title="${esc(p.titikGudang || "")}" placeholder="Tempel link Google Maps"></div>
        <div><span class="hint">Alamat</span><input class="in" id="gAlamat" data-k="params.jalurGudang.alamat" value="${esc((p.jalurGudang || {}).alamat || "")}" placeholder="Terisi otomatis"></div>
        <div><span class="hint">Kota/Kabupaten</span><input class="in" id="gKota" data-k="params.jalurGudang.kota" value="${esc((p.jalurGudang || {}).kota || "")}" placeholder="Terisi otomatis"></div>
        <div><span class="hint">Latitude</span><input class="in mono" id="gLat" data-gate="lat" value="${(() => { const g = parseKoordinat(p.titikGudang); return g && g.lat != null ? g.lat : ""; })()}" placeholder="-5.10"></div>
        <div><span class="hint">Longitude</span><input class="in mono" id="gLng" data-gate="lng" value="${(() => { const g = parseKoordinat(p.titikGudang); return g && g.lat != null ? g.lng : ""; })()}" placeholder="119.48"></div>
      </div>
      <p class="hint help">Semua rit keluar dan masuk gudang lewat titik ini. Kosongkan bila bebas.</p><span id="gMsg" class="msg">${(() => { const g = parseKoordinat(p.titikGudang); return !p.titikGudang ? "" : g && g.lat != null ? "" : g && g.short ? "Link pendek tidak terbaca: buka dulu, lalu salin URL lengkapnya, atau isi koordinat." : "Koordinat tidak terbaca dari link."; })()}</span></div>
  </div>
  <div class="card pad" style="display:grid;gap:12px">
    <div class="head"><div><h3>Jalan yang diblok</h3><p class="hint help" style="margin-top:4px">Rute tidak melewati jalan ini. Cukup tulis sebagian nama, mis. <b>Tol Reformasi</b>.</p></div></div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" checked disabled title="Sepeda motor tidak boleh masuk jalan tol"> <span><b>Blok semua jalan tol</b> <span class="hint">(selalu aktif: sepeda motor dilarang masuk tol)</span> <span class="hint">(Tol Reformasi, Tol Ir. Sutami, Tol Pelabuhan, dan tol lain)</span></span></label>
    <div style="display:grid;gap:6px">${p.jalanBlok.daftar.map((j, i) => `<div class="brow" style="grid-template-columns:auto minmax(0,1fr) auto"><input type="checkbox" data-k="params.jalanBlok.daftar.${i}.aktif" ${j.aktif !== false ? "checked" : ""} aria-label="Aktif"><input class="in" data-k="params.jalanBlok.daftar.${i}.nama" value="${esc(j.nama || "")}" placeholder="Nama jalan, mis. Tol Reformasi"><button class="btn icon" type="button" data-del="params.jalanBlok.daftar|${i}" aria-label="Hapus">✕</button></div>`).join("") || '<span class="off">Belum ada jalan yang diblok.</span>'}</div>
    <div><button class="btn" type="button" id="addJB">＋ Tambah jalan</button></div>
  </div>
  <div class="card">
    <div class="head" style="padding:14px 16px 0"><div><h3>Aktivitas per hari</h3><p class="hint help" style="margin-top:4px">Mis. pembersihan, antri BBM. Naik/turun barang di gudang dihitung otomatis dari muatan. Aktivitas yang tidak masuk jam shift dijalankan lebih dulu dan menggeser jam mulai.</p></div><button class="btn" type="button" id="addA">＋ Tambah aktivitas</button></div>
    <div class="tbl-wrap lock"><table><thead><tr><th>Jenis aktivitas</th><th class="num">Durasi (menit)</th><th>Hari</th><th title="Setelah kembali = persiapan rit berikutnya">Waktu pelaksanaan</th><th>Berlaku</th><th>Masuk jam shift</th><th></th></tr></thead><tbody>${acts || `<tr><td colspan="7" class="empty">Belum ada aktivitas.</td></tr>`}</tbody></table></div>
  </div>
  <div class="card pad">
    <details class="adv"><summary>Lalu lintas &amp; jalan (lanjutan)</summary>
      <div class="grid2">
        <div style="display:grid;gap:12px;align-content:start">
          <div class="field"><label>Faktor jarak jalan (tanpa tol)</label>${num("params.lalin.faktorJalan", L.faktorJalan)}<span class="hint help">Cadangan bila jarak jalan belum ada: garis lurus × faktor.</span></div>
          <div class="field"><label>Batas antar kota</label><div class="row">${num("params.lalin.batasAntarKotaKm", L.batasAntarKotaKm, "1", 'style="max-width:110px"')}<span>km garis lurus</span></div><span class="hint help">Lebih jauh dari batas ini memakai faktor antar kota.</span></div>
        </div>
        <div style="display:grid;gap:12px;align-content:start">
          <div class="field"><label>Faktor macet (pengali waktu tempuh)</label><span class="hint help">Waktu tempuh = jarak ÷ kecepatan × faktor.</span>
            <div class="brow" style="grid-template-columns:1fr 90px"><span>Dalam kota</span>${num("params.lalin.fDalamKota", L.fDalamKota)}</div>
            <div class="brow" style="grid-template-columns:1fr 90px"><span>Antar kota</span>${num("params.lalin.fAntarKota", L.fAntarKota)}</div></div>
          <div class="field"><label>Jam sibuk (faktor tambahan)</label>${peaks || '<span class="off">Tidak ada</span>'}<div><button class="btn sm" type="button" id="addPeak">＋ Tambah jam sibuk</button></div></div>
        </div>
      </div>
    </details>
  </div>`;
  $("#addA").onclick = () => { p.aktivitas.push({ id: uid("a"), nama: "Aktivitas baru", durasi: 30, hari: [true, true, true, true, true, true, true], waktu: "sebelum", berlaku: "semua", dihitung: true }); save(); renderParameter(); };
  $("#addJB").onclick = () => { p.jalanBlok.daftar.push({ id: uid("j"), nama: "", aktif: true }); save(); renderParameter(); const ins = document.querySelectorAll('[data-k^="params.jalanBlok.daftar."][data-k$=".nama"]'); if (ins.length) ins[ins.length - 1].focus(); };
  $("#addPeak").onclick = () => { L.jamSibuk.push({ mulai: "07:00", selesai: "09:00", faktor: 1.2 }); save(); renderParameter(); $("details.adv").open = true; };
}

/* ---------- Plan ---------- */
/* Optimasi mendalam: plan biasa tampil langsung, lalu versi mendalam dihitung bertahap di latar (layar tetap responsif). */
const deepJob = { id: 0, run: false, k: 0, n: 0, fase: "", g: null };
function stopDeep() { if (deepJob.g) { try { deepJob.g.return(); } catch (e) {} } deepJob.g = null; deepJob.run = false; deepJob.id++; deepNote(); }
function startDeep() {
  stopDeep(); if (!plan || plan.error || state.params.optimasiMendalam === false) return;
  const id = deepJob.id, base = plan.opt ? plan.opt.akhir : null;
  const baseW = planWeeks ? planWeeks.map(P => P && P.opt ? P.opt.akhir : null) : [base];
  let g; try { g = deepWeeks(); } catch (e) { return; }
  Object.assign(deepJob, { run: true, k: 0, n: 0, fase: "variasi", g }); deepNote();
  const step = () => {
    if (id !== deepJob.id) return;
    const t = Date.now(); let r;
    try { do { r = g.next(); if (!r.done) Object.assign(deepJob, r.value); } while (!r.done && Date.now() - t < 60); }
    catch (e) { console.error(e); deepJob.g = null; deepJob.run = false; deepNote(); return; }
    if (!r.done) { deepNote(); setTimeout(step, 0); return; }
    deepJob.g = null; deepJob.run = false;
    const W = r.value; if (!W || !W.length || W.some(P => !P || P.error)) { deepNote(); return; }
    const quick = planWeeks || [];
    // jangan pernah lebih buruk dari plan cepat; dibandingkan per siklus agar rute mingguan tetap sama di semua minggu
    const cyc = A => A.reduce((a, P) => a + (P && P.opt ? P.opt.cost : Infinity), 0);
    if (quick.length === W.length && cyc(quick) <= cyc(W)) { deepNote(); toast("Optimasi selesai: plan cepat sudah yang paling efisien.", 4000); return; }
    W.forEach((P, w) => { if (P.opt) P.opt.biasa = baseW[w] || null; });
    planWeeks = W; weekCache.meta = W.meta; if (weekSel >= W.length) weekSel = 0; plan = W[weekSel]; mapDrawn = null;
    if (["plan", "gantt", "peta"].includes(tab)) renderTab(); else deepNote();
    const tot = weeksTotal(W), b0 = baseW.filter(Boolean);
    if (b0.length) toast("Optimasi selesai: " + tot.rit + " rit, " + fmtNum(tot.km) + " km" + (W.length > 1 ? " dalam " + W.length + " minggu" : "") + " (plan cepat: " + b0.reduce((a, x) => a + x.rit, 0) + " rit, " + fmtNum(b0.reduce((a, x) => a + x.km, 0)) + " km).", 5000);
  };
  setTimeout(step, 30);
}
function deepNoteHtml() {
  if (!deepJob.run) return "";
  const pct = deepJob.n ? Math.round(deepJob.k / deepJob.n * 100) : 0;
  return `<div class="banner info"><span class="spin" aria-hidden="true"></span><div><b>Optimasi berjalan… <span id="deepPct">${pct}% (${esc(deepJob.fase)})</span></b>. Plan di bawah hasil cepat, akan diganti bila ada yang lebih hemat.</div><button class="btn sm" type="button" id="btnStopDeep">Hentikan</button></div>`;
}
function deepNote() {
  const el = document.getElementById("deepNote"), pc = document.getElementById("deepPct");
  if (el && deepJob.run && pc) pc.textContent = (deepJob.n ? Math.round(deepJob.k / deepJob.n * 100) : 0) + "% (" + deepJob.fase + ")"; // perbarui teks saja, tombol tidak dibuat ulang
  else if (el) el.innerHTML = deepNoteHtml();
  if (!deepJob.run && document.getElementById("spareNote")) { document.getElementById("spareNote").innerHTML = spareHtml(); spareLater(); } // saran cadangan menunggu optimasi selesai
  const sb = document.getElementById("btnStopDeep"); if (sb && !sb.onclick) sb.onclick = () => { stopDeep(); toast("Optimasi dihentikan. Plan cepat tetap dipakai."); };
  const bp = document.getElementById("btnPlan"); if (bp) bp.textContent = deepJob.run ? "⏳ Mengoptimasi " + (deepJob.n ? Math.round(deepJob.k / deepJob.n * 100) : 0) + "%" : "▶ Buat Plan";
}
function* deepWeeks() { // optimasi mendalam: rute dasar store mingguan dioptimasi mendalam, lalu store 2–5 mingguan disisipkan per minggu
  const g = weeksGen(state, { mendalam: true }); let r;
  while (!(r = g.next()).done) { const v = r.value; yield { fase: v.fase, k: v.n ? v.k / v.n * 100 : 0, n: 100 }; }
  return r.value;
}
function weeksTotal(W) { const T = { rit: 0, km: 0, jam: 0, kunj: 0, un: 0 }; (W || []).forEach(P => { if (!P || P.error) return; T.rit += P.trips.length; T.km += P.trips.reduce((a, t) => a + t.km, 0); T.jam += P.trips.reduce((a, t) => a + t.dur, 0) / 60; T.kunj += P.trips.reduce((a, t) => a + t.stops.length, 0); T.un += P.unserved.length; }); return T; }
function weekLabel(w) { return "Minggu " + (w + 1); } // tanpa tanggal: rute dipakai permanen berulang sampai plan baru
function weekBarHtml() {
  if (!planWeeks || planWeeks.length < 2) return "";
  return `<div class="weekbar" role="tablist" aria-label="Pilih minggu">${planWeeks.map((P, w) => `<button type="button" class="dchip big ${w === weekSel ? "on" : ""}" data-week="${w}" title="${esc(weekLabel(w))}">${esc(weekLabel(w))}${P && !P.error ? ` <span class="hint">${P.trips.length} rit</span>` : ""}</button>`).join("")}</div>`;
}
document.addEventListener("click", e => { const b = e.target.closest("[data-week]"); if (!b || !planWeeks) return; weekSel = +b.dataset.week; plan = planWeeks[weekSel]; mapDrawn = null; renderTab(); });
function runPlan(silent) {
  stopDeep();
  try { const W = buildWeeks(state, { mendalam: false }); planWeeks = W; weekCache.meta = W.meta; if (weekSel >= W.length) weekSel = 0; plan = W[weekSel] || W[0]; }
  catch (e) { plan = { error: "Gagal membuat plan: " + e.message }; planWeeks = null; console.error(e); }
  planDirty = false; mapDrawn = null; planSavedAt = 0;
  if (!plan.error) { unsaved = true; saveStatus(); } // plan baru: tekan Simpan agar tampil lagi saat web dibuka
  if (!plan.error && state.params.optimasiMendalam !== false) startDeep();
  if (!silent) { if (plan.error) toast(plan.error, 4000); else { const T = weeksTotal(planWeeks); toast("Plan dibuat: " + T.rit + " rit" + (planWeeks.length > 1 ? " dalam " + planWeeks.length + " minggu" : "") + (T.un ? ", " + T.un + " kunjungan belum terlayani" : "")); } }
  setTimeout(maybeHitungJarak, 0);
}
$("#btnSave").onclick = () => commitSave(); saveStatus();
$("#btnPlan").onclick = () => { runPlan(); if (!["plan", "gantt", "peta"].includes(tab)) setTab("plan"); else renderTab(); };

function weeksCard() {
  if (!planWeeks || planWeeks.length < 2) return "";
  const T = weeksTotal(planWeeks), M = weekCache.meta || {};
  const rows = planWeeks.map((P, w) => { const t = weeksTotal([P]); return `<tr class="${w === weekSel ? "sel" : ""}"><td><button type="button" class="btn sm ghost" data-week="${w}">${esc(weekLabel(w))}</button></td><td class="num mono">${t.rit}</td><td class="num mono">${t.kunj}</td><td class="num mono">${fmtNum(t.km)} km</td><td class="num mono">${fmtNum(t.jam, 1)} jam</td><td class="num mono" style="${t.un ? "color:var(--bad);font-weight:600" : ""}">${t.un}</td></tr>`; }).join("");
  return `<div class="card pad" style="display:grid;gap:10px"><div><h3>Siklus ${planWeeks.length} minggu</h3><p class="hint help" style="margin-top:4px">Plan berulang tiap ${planWeeks.length} minggu${M.exact === false ? " (siklus dipotong)" : ""}. Rute mingguan sama tiap minggu; store 1x per 2–5 minggu disisipkan di minggu kirimnya.</p></div>
    <div class="tbl-wrap" style="max-width:760px"><table><thead><tr><th>Minggu</th><th class="num">Rit</th><th class="num">Kunjungan</th><th class="num">Jarak</th><th class="num">Jam kerja</th><th class="num">Belum terlayani</th></tr></thead><tbody>${rows}<tr class="tot"><td><b>Total siklus</b></td><td class="num mono"><b>${T.rit}</b></td><td class="num mono"><b>${T.kunj}</b></td><td class="num mono"><b>${fmtNum(T.km)} km</b></td><td class="num mono"><b>${fmtNum(T.jam, 1)} jam</b></td><td class="num mono"><b>${T.un}</b></td></tr></tbody></table></div></div>`;
}
function vehLabel(v) { return (v.jenis || "Kendaraan") + (v.plat ? " · " + v.plat : ""); }
function gmapsLink(t) {
  const d = plan.depot, pulang = !isEksVeh(t.veh); const pts = [[d.lat, d.lng]].concat(gatePt(state) ? [gatePt(state)] : [], t.stops.map(s => [s.store.lat, s.store.lng]), pulang && gatePt(state) ? [gatePt(state)] : [], pulang ? [[d.lat, d.lng]] : []);
  return "https://www.google.com/maps/dir/" + pts.map(p => p[0] + "," + p[1]).join("/") + "/data=!4m4!4m3!2m1!2b1!3e0";
}
function tripColor(t, i) { const pal = ["#2563eb", "#e11d48", "#16a34a", "#9333ea", "#ea8c00", "#0891b2", "#be185d", "#4d7c0f", "#7c3aed", "#c2410c"]; return pal[i % pal.length]; }

/* Ringkasan per kendaraan (dipakai tab Plan & Excel) */
function vehSummary(plan) {
  const H = plan.H || 480;
  const sum = T => {
    const rit = T.length, kunj = T.reduce((a, t) => a + t.stops.length, 0), del = T.reduce((a, t) => a + t.kgDel, 0), pick = T.reduce((a, t) => a + t.kgPick, 0), km = T.reduce((a, t) => a + t.km, 0), dur = T.reduce((a, t) => a + t.dur, 0);
    const jamPct = rit ? dur / (rit * H) : 0;
    const muatPct = rit ? T.reduce((a, t) => a + Math.max(t.kgDel, t.kgPick) / (+t.veh.kapasitasKg || 1), 0) / rit : 0;
    return { rit, kunj, del, pick, km, jam: dur / 60, jamPct, muatPct };
  };
  const rows = plan.vehicles.map((v, vi) => Object.assign({ v }, sum(plan.trips.filter(t => t.vIdx === vi))));
  return { rows, total: sum(plan.trips) };
}
function vehTable(plan) {
  const S = vehSummary(plan);
  const pctCell = p => `<td class="num mono">${fmtNum(p * 100)}% <span class="meter"><i style="width:${Math.min(100, p * 100)}%"></i></span></td>`;
  const tr = (lbl, r, b) => `<tr${b ? ' style="font-weight:700;background:var(--surface2)"' : ""}><td>${lbl}</td><td class="num mono">${r.rit}</td><td class="num mono">${r.kunj}</td><td class="num mono">${fmtNum(r.del)} kg <span class="sub">${tonSub(r.del)}</span></td><td class="num mono">${fmtNum(r.pick)} kg <span class="sub">${tonSub(r.pick)}</span></td><td class="num mono">${fmtNum(r.km, 1)} km</td>${pctCell(r.jamPct)}${pctCell(r.muatPct)}</tr>`;
  return `<div class="card"><div class="head" style="padding:14px 16px 0"><div><h3>Ringkasan per kendaraan</h3><p class="hint help" style="margin-top:4px">% jam kerja = rata-rata shift dibanding ${fmtNum(+state.params.jamShift, +state.params.jamShift % 1 ? 1 : 0)} jam. % muatan = rata-rata isi rit dibanding kapasitas.</p></div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Kendaraan</th><th class="num">Total rit</th><th class="num">Total kunjungan</th><th class="num">Muatan diantar</th><th class="num">Muatan dinaikkan</th><th class="num">Jarak tempuh</th><th class="num">% jam kerja</th><th class="num">% muatan</th></tr></thead><tbody>
    ${S.rows.map(r => tr(`<div style="display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;min-width:150px"><b>${esc(r.v.jenis)}</b>${r.v.plat ? `<span class="plate">${esc(r.v.plat)}</span>` : ""}</div>`, r)).join("")}
    ${S.rows.length > 1 ? tr("Total", S.total, true) : ""}
    </tbody></table></div></div>`;
}


/* Saran kendaraan cadangan (Gandi 2026-12-02): bila masih ada yang belum terlayani, mesin mencoba tiap kendaraan nonaktif
   (plan cepat, sebagai perkiraan) dan menampilkan yang mengurangi sisa, dengan tombol untuk mengaktifkannya. Plan tidak diubah otomatis. */
const spare = { sig: null, res: null };
function spareUn() { return (planWeeks || (plan ? [plan] : [])).reduce((a, P) => a + (P && !P.error ? P.unserved.length : 0), 0); }
function spareCalc() {
  const sig = inputSig(state); if (spare.sig === sig) return spare.res;
  const idx = state.vehicles.map((v, i) => i).filter(i => state.vehicles[i].aktif === false && +state.vehicles[i].kapasitasKg > 0);
  let res = { none: !idx.length, opts: [] };
  if (idx.length) {
    const run = on => { const s = clone(state); delete s.savedPlan; on.forEach(i => { s.vehicles[i].aktif = true; }); try { const W = buildWeeks(s, { mendalam: false }); return W.some(P => !P || P.error) ? null : weeksTotal(W); } catch (e) { return null; } };
    const base = run([]);
    if (base) {
      const opts = idx.map(i => ({ on: [i], t: run([i]) }));
      if (idx.length > 1 && !opts.some(o => o.t && !o.t.un)) opts.push({ on: idx, t: run(idx) });
      res.base = base; res.opts = opts.filter(o => o.t && o.t.un < base.un).sort((a, b) => a.t.un - b.t.un || a.t.km - b.t.km).slice(0, 3);
    }
  }
  spare.sig = sig; spare.res = res; return res;
}
function spareHtml() {
  const sig = inputSig(state);
  if (spare.sig !== sig || !spare.res) return deepJob.run ? "Saran kendaraan cadangan dihitung setelah optimasi selesai." : "Mencari saran kendaraan cadangan…";
  const R = spare.res;
  if (R.none) return "Semua kendaraan sudah aktif. Coba tambah shift, jam kerja, atau hari beroperasi.";
  if (!R.opts.length) return "Kendaraan cadangan juga tidak menolong. Coba tambah shift, jam kerja, atau hari beroperasi.";
  const sg = n => (n > 0 ? "+" : "") + fmtNum(n);
  return "<b>Saran kendaraan cadangan</b> (perkiraan plan cepat):<br>" + R.opts.map(o => `• Aktifkan <b>${o.on.map(i => esc(vehLabel(state.vehicles[i]))).join(" + ")}</b>: sisa ${o.t.un}, ${sg(o.t.rit - R.base.rit)} rit, ${sg(Math.round(o.t.km - R.base.km))} km <button class="btn sm" type="button" data-spare="${o.on.join(",")}">Aktifkan</button>`).join("<br>");
}
function spareLater() {
  if (!plan || plan.error || !spareUn() || deepJob.run || spare.sig === inputSig(state)) return;
  setTimeout(() => { if (!plan || plan.error || !spareUn() || deepJob.run) return; spareCalc(); const el = document.getElementById("spareNote"); if (el) el.innerHTML = spareHtml(); }, 50);
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-spare]"); if (!b) return;
  const on = b.dataset.spare.split(",").map(Number).filter(i => state.vehicles[i]); if (!on.length) return;
  on.forEach(i => { state.vehicles[i].aktif = true; }); save();
  runPlan(); renderTab();
});

function renderPlan() {
  const el = $("#p-plan");
  if (!plan) { el.innerHTML = '<div class="head"><div><h2>Plan Distribusi Mingguan</h2></div></div><div class="empty">Belum ada plan. Periksa data di tab 1–4, lalu klik <b>▶ Buat Plan</b> di kanan atas.</div>'; return; }
  if (plan.error) { el.innerHTML = `<div class="head"><div><h2>Plan Distribusi</h2></div></div><div class="banner bad"><b>Plan belum bisa dibuat.</b> ${esc(plan.error)}</div>`; return; }
  const T = plan.trips;
  const kg = T.reduce((a, t) => a + t.kgDel, 0), pk = T.reduce((a, t) => a + t.kgPick, 0), km = T.reduce((a, t) => a + t.km, 0);
  const capUsed = T.length ? T.reduce((a, t) => a + Math.max(t.kgDel, t.kgPick) / (+t.veh.kapasitasKg || 1), 0) / T.length : 0;
  const nVisit = T.reduce((a, t) => a + t.stops.length, 0);
  const avgDur = T.length ? T.reduce((a, t) => a + t.dur, 0) / T.length : 0, avgPct = avgDur / (plan.H || 480);
  let html = weekBarHtml() + `<div class="head"><div><h2>Plan Distribusi Mingguan${planWeeks && planWeeks.length > 1 ? " · " + esc(weekLabel(weekSel)) : ""}</h2><p>Gudang: <b>${esc(plan.depot.nama)}</b></p><p class="help">Urutan prioritas: semua store terlayani, rit paling sedikit, lalu jam kerja dan jarak terpendek. Kapasitas, jam shift, istirahat, dan jam buka dipatuhi.</p>${plan.opt && plan.opt.harianTetap ? `<p class="help"><b>Rute harian tetap:</b> ${plan.opt.harianTetap.store} store yang dikirim setiap hari memakai rute yang sama setiap hari (motor, rit, dan urutan store sama), dihitung dari hari ${esc(HARI[plan.opt.harianTetap.hariAcuan])}.</p>` : ""}</div></div>
    ${dirtyBanner()}
    ${planSavedAt ? `<div class="hint" style="margin:-4px 0 12px">📌 Plan tersimpan (${esc(new Date(planSavedAt).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }))}). Klik ▶ Buat Plan untuk hitung ulang.</div>` : ""}
    <div id="deepNote">${deepNoteHtml()}</div>
    <div id="roadNote">${roadNoteHtml()}</div>
    <div class="tiles">
      <div class="tile"><div class="k">Total rit</div><div class="v">${T.length}<small>rit/mgg</small></div></div>
      <div class="tile"><div class="k">Kunjungan</div><div class="v">${nVisit}<small>titik</small></div></div>
      <div class="tile"><div class="k">Muatan diantar</div><div class="v">${fmtNum(kg / 1000, 1)}<small>ton</small></div></div>
      <div class="tile"><div class="k">Barang dinaikkan</div><div class="v">${fmtNum(pk / 1000, 1)}<small>ton</small></div></div>
      <div class="tile"><div class="k">Jarak tempuh</div><div class="v">${fmtNum(km)}<small>km</small></div></div>
      <div class="tile" title="Rata-rata durasi kerja per shift dibanding batas ${state.params.jamShift} jam per shift"><div class="k">Jam kerja / shift (dari ${fmtNum(+state.params.jamShift, +state.params.jamShift % 1 ? 1 : 0)} jam)</div><div class="v">${fmtNum(avgPct * 100)}<small>% · ${fmtNum(avgDur / 60, 1)} jam</small></div></div>
      <div class="tile"><div class="k">Rata-rata isi muatan</div><div class="v">${fmtNum(capUsed * 100)}<small>%</small></div></div>
      <div class="tile ${plan.unserved.length ? "alert" : ""}"><div class="k">Belum terlayani</div><div class="v">${plan.unserved.length}<small>kunjungan</small></div></div>
    </div>`;
  html += weeksCard();
  html += vehTable(plan);
  // kartu "Fairness antar kendaraan" disembunyikan atas permintaan Gandi (pengaturan fairness di Parameter tetap berlaku)
  if (plan.unserved.length) html += `<div class="banner bad"><div><b>${plan.unserved.length} kunjungan tidak muat di jadwal.</b> <br>${plan.unserved.map(u => "• " + esc(u.store.nama) + " (" + HARI[u.day] + "): " + esc(u.reason)).join("<br>")}<div id="spareNote" style="margin-top:6px">${spareHtml()}</div></div></div>`;
  if (plan.warn.length) html += `<div class="banner warn"><div>${plan.warn.map(esc).join("<br>")}</div></div>`;
  { const EK = adaEks(state) ? [] : state.stores.filter(s => s.aktif !== false && s.antaran === "Ekspedisi"); if (EK.length) html += `<div class="banner info"><div><b>${EK.length} store dikirim lewat ekspedisi</b> (tidak masuk rute armada): ${EK.map(s => esc(s.nama)).join(", ")}</div></div>`; }
  for (const d of plan.days) {
    const td = T.filter(t => t.day === d);
    const dkg = td.reduce((a, t) => a + t.kgDel, 0);
    html += `<div class="dayblock"><div class="dayhead"><span class="dot" style="background:var(--d${d})"></span><h3>${HARI[d]}</h3><span class="pill">${td.length} rit</span><span class="pill">${ton(dkg)}</span><span class="pill">${fmtNum(td.reduce((a, t) => a + t.km, 0))} km</span><span class="hint">Istirahat: ${(state.breaks[d] || []).map(b => b.mulai + "–" + b.selesai).join(", ") || "-"}</span></div>`;
    if (!td.length) html += `<div class="card empty">Tidak ada rit.</div>`;
    for (const t of td) {
      const pct = t.kgDel / (+t.veh.kapasitasKg || 1);
      html += `<div class="card trip"><div class="trip-h"><span class="veh">${esc(t.veh.jenis)}</span>${t.veh.plat ? `<span class="plate">${esc(t.veh.plat)}</span>` : ""}<span class="pill ok">Shift ${t.shift}${t.rit ? " · Rit " + t.rit : ""}</span>
        <div class="meta"><span>Mulai shift <b>${fmtJam(t.shiftStart)}</b></span><span>Berangkat <b>${fmtJam(t.dep)}</b></span><span>${isEksVeh(t.veh) ? "Selesai" : "Kembali"} <b>${fmtJam(t.ret)}</b></span>${t.end > t.ret + 0.5 ? `<span>Selesai di gudang <b>${fmtJam(t.end)}</b></span>` : ""}<span>Durasi <b>${fmtNum(t.dur / 60, 1)} jam</b></span><span>Muatan <b>${fmtNum(t.kgDel)} kg</b> <span class="meter"><i style="width:${Math.min(100, pct * 100)}%"></i></span> ${fmtNum(pct * 100)}%</span>${t.kgPick ? `<span>Dinaikkan <b>${fmtNum(t.kgPick)} kg</b></span>` : ""}<span><b>${fmtNum(t.km, 1)}</b> km</span></div>
        <a href="${gmapsLink(t)}" target="_blank" rel="noopener">Buka di Google Maps ↗</a></div>
        <div class="tbl-wrap"><table><thead><tr><th>#</th><th>Store</th><th>Kegiatan</th><th class="num">Berat</th><th class="num">Jarak</th><th class="num">Tempuh</th><th class="num">Jam berangkat</th><th class="num">Jam tiba</th><th class="num">Mulai bongkar/muat</th><th class="num">Jam selesai</th><th class="num" title="Jam istirahat yang terpotong antara berangkat dan selesai">Istirahat</th><th>Jam buka</th></tr></thead><tbody>
        ${t.stops.map((s, i) => `<tr><td class="mono">${i + 1}</td><td>${esc(s.store.nama)}</td><td>${s.store.loading === "Menaikkan" ? '<span class="tag pick">Menaikkan</span>' : '<span class="tag drop">Menurunkan</span>'}</td><td class="num mono">${fmtNum(s.store.beratKg)} kg</td><td class="num mono">${fmtNum(s.km, 1)} km</td><td class="num mono">${fmtNum(s.drive)} mnt</td><td class="num mono">${fmtJam(s.depart)}</td><td class="num mono">${fmtJam(s.arr)}</td><td class="num mono">${fmtJam(s.start)}${s.wait > 0.5 ? `<span class="sub">tunggu buka ${fmtNum(s.wait)} mnt</span>` : ""}</td><td class="num mono"><b>${fmtJam(s.fin)}</b></td><td class="num mono">${s.brk > 0.5 ? fmtNum(s.brk) + " mnt" : "–"}</td><td class="mono">${esc(s.store.buka || "")}–${esc(s.store.tutup || "")}</td></tr>`).join("")}
        ${isEksVeh(t.veh) ? `<tr><td class="mono">■</td><td colspan="10" class="hint">Ekspedisi selesai di store terakhir (tidak kembali ke gudang)</td></tr>` : `<tr><td class="mono">↩</td><td colspan="3" class="hint">Kembali ke ${esc(plan.depot.nama)}</td><td class="num mono">${fmtNum(t.backKm, 1)} km</td><td class="num mono">${fmtNum(t.backMin)} mnt</td><td class="num mono">${fmtJam(t.backDep)}</td><td class="num mono"><b>${fmtJam(t.ret)}</b></td><td></td><td></td><td class="num mono">${t.backBrk > 0.5 ? fmtNum(t.backBrk) + " mnt" : "–"}</td><td></td></tr>`}
        ${t.segs.filter(g => g.after).map(g => `<tr><td class="mono">⟳</td><td colspan="5" class="hint">${esc(g.label)}</td><td class="num mono">${fmtJam(g.start)}</td><td></td><td></td><td class="num mono"><b>${fmtJam(g.end)}</b></td><td class="num mono">${(() => { const b = (plan.ctxBreaks[t.day] || []).reduce((s, [p, q]) => s + Math.max(0, Math.min(q, g.end) - Math.max(p, g.start)), 0); return b > 0.5 ? fmtNum(b) + " mnt" : "–"; })()}</td><td></td></tr>`).join("")}
        </tbody></table></div></div>`;
    }
    html += `</div>`;
  }
  el.innerHTML = html; roadNote(); deepNote(); spareLater();
}

/* ---------- Gantt ---------- */
function renderGantt() {
  const el = $("#p-gantt");
  if (!plan || plan.error) { el.innerHTML = `<div class="head"><div><h2>Gantt Armada</h2></div></div><div class="banner bad">${esc(plan ? plan.error : "Belum ada plan. Klik ▶ Buat Plan di kanan atas.")}</div>`; return; }
  const rows = [];
  // satu baris per hari × kendaraan × shift
  let grp = 0;
  plan.days.forEach(d => plan.vehicles.forEach((v, vi) => {
    const tv = plan.trips.filter(t => t.day === d && t.vIdx === vi);
    const nSh = Math.max(1, ...tv.map(t => t.shift));
    for (let sh = 1; sh <= nSh; sh++) rows.push({ d, v, vi, sh, grp, firstOfVeh: sh === 1, trips: tv.filter(t => t.shift === sh) });
    grp++;
  }));
  let tMin = Infinity, tMax = -Infinity;
  plan.trips.forEach(t => { t.segs.forEach(s => { tMin = Math.min(tMin, s.start); tMax = Math.max(tMax, s.end); }); });
  if (!isFinite(tMin)) { tMin = 360; tMax = 1320; }
  tMin = Math.floor(Math.min(tMin, toMin(state.params.jamMulai) ?? 480) / 60) * 60; tMax = Math.ceil(tMax / 60) * 60;
  const narrow = (el.clientWidth || 999) < 640;
  const LW = narrow ? 178 : 250, RH = 30, TOP = 34, LBL = 190, NM = narrow ? 12 : 22;
  ganttW = el.clientWidth || 0;
  const avail = (el.clientWidth || 0) - 22 - LW - LBL; // lebar sumbu waktu agar Gantt muat tanpa geser ke samping
  const PX = avail > 0 ? Math.max(26, Math.min(96, avail / ((tMax - tMin) / 60))) : 64;
  const W = LW + (tMax - tMin) / 60 * PX + LBL;
  let labels = "";
  const H = TOP + rows.length * RH + 10;
  const x = m => LW + (m - tMin) / 60 * PX;
  const segCol = { aktivitas: "var(--seg-act)", jalan: "var(--seg-drive)", bongkar: "var(--seg-drop)", muat: "var(--seg-pick)", tunggu: "var(--seg-wait)" };
  let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gantt jadwal armada">`;
  for (let m = tMin; m <= tMax; m += 60) svg += `<line x1="${x(m)}" x2="${x(m)}" y1="${TOP - 6}" y2="${H - 10}" stroke="var(--line)"/>` + (PX >= 42 || (m - tMin) % 120 === 0 ? `<text x="${x(m)}" y="${TOP - 12}" text-anchor="middle" font-size="11" fill="var(--muted)">${fmtJam(m)}</text>` : "");
  let prevD = null;
  rows.forEach((r, i) => {
    const y = TOP + i * RH;
    if (r.d !== prevD) { if (prevD !== null) svg += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--muted)" stroke-width="1"/>`; prevD = r.d; }
    if (r.grp % 2 === 0) svg += `<rect x="0" y="${y}" width="${W}" height="${RH}" fill="var(--surface2)" opacity=".5"/>`;
    if (r.firstOfVeh && i > 0 && rows[i - 1].d === r.d) svg += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="1"/>`;
    if (!r.firstOfVeh) svg += `<line x1="${LW - 8}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-dasharray="3 3"/>`;
    (plan.ctxBreaks[r.d] || []).forEach(([a, b]) => { if (b > tMin && a < tMax) svg += `<rect x="${x(Math.max(a, tMin))}" y="${y}" width="${(Math.min(b, tMax) - Math.max(a, tMin)) / 60 * PX}" height="${RH}" fill="var(--brk)" data-tip="${esc("<b>Istirahat</b><br>" + HARI[r.d] + " " + fmtJam(a) + "–" + fmtJam(b))}"/>`; });
    const first = rows.findIndex(q => q.d === r.d) === i;
    svg += `<text x="10" y="${y + RH / 2 + 4}" font-size="12" fill="var(--fg)">${first ? `<tspan font-weight="700" fill="${dayColor(r.d)}">${HARI3[r.d]}</tspan>  ` : `<tspan fill="transparent">${HARI3[r.d]}</tspan>  `}${r.firstOfVeh ? esc((r.v.jenis + " " + (r.v.plat || "")).slice(0, NM) + ((r.v.jenis + " " + (r.v.plat || "")).length > NM ? "…" : "")) : `<tspan fill="transparent">${esc((r.v.jenis + " " + (r.v.plat || "")).slice(0, NM) + ((r.v.jenis + " " + (r.v.plat || "")).length > NM ? "…" : ""))}</tspan>`}</text><rect x="${LW - 62}" y="${y + 7}" width="50" height="16" rx="8" fill="${r.trips.length ? "var(--sel)" : "none"}" stroke="${r.trips.length ? "none" : "var(--line)"}"/><text x="${LW - 37}" y="${y + RH / 2 + 4}" font-size="10.5" font-weight="600" text-anchor="middle" fill="${r.trips.length ? "var(--sel-fg)" : "var(--muted)"}">Shift ${r.sh}</text>${r.trips.length ? "" : `<text x="${LW + 6}" y="${y + RH / 2 + 4}" font-size="11" fill="var(--muted)" font-style="italic">tidak ada rit</text>`}`;
    r.trips.forEach(t => {
      t.segs.forEach(s => {
        // pecah segmen di jam istirahat agar bar tidak menutupi istirahat
        const parts = splitByBreaks(s.start, s.end, plan.ctxBreaks[r.d] || []);
        parts.forEach(([a, b]) => {
          const w = Math.max(1, (b - a) / 60 * PX);
          const tip = `<b>${esc(s.label)}</b><br>${HARI[r.d]} · Shift ${t.shift}<br>${fmtJam(s.start)}–${fmtJam(s.end)}${s.kg ? "<br>" + fmtNum(s.kg) + " kg" : ""}${s.km ? "<br>" + fmtNum(s.km, 1) + " km" : ""}`;
          svg += `<rect x="${x(a)}" y="${y + 6}" width="${w}" height="${RH - 12}" rx="2" fill="${segCol[s.type]}" data-tip="${esc(tip)}"/>`;
        });
      });
      if (t === r.trips[r.trips.length - 1]) labels += `<text x="${x(t.end) + 5}" y="${y + RH / 2 + 4}" font-size="10.5" fill="var(--muted)" paint-order="stroke" stroke="var(--surface)" stroke-width="4" stroke-linejoin="round">Shift ${t.shift} · ${fmtJam(t.shiftStart)}–${fmtJam(t.endShift)} (${fmtNum(t.dur / 60, 1)} jam)</text>`;
      const lim = t.shiftStart + plan.H;
      if (lim <= tMax) svg += `<line x1="${x(lim)}" x2="${x(lim)}" y1="${y + 3}" y2="${y + RH - 3}" stroke="var(--bad)" stroke-width="1.5" stroke-dasharray="2 2" data-tip="${esc("<b>Batas jam shift " + t.shift + "</b><br>" + fmtJam(lim))}"/>`;
    });
  });
  svg += labels + `</svg>`;
  el.innerHTML = weekBarHtml() + `<div class="head"><div><h2>Gantt Armada${planWeeks && planWeeks.length > 1 ? " · " + esc(weekLabel(weekSel)) : ""}</h2><p class="help">Satu baris per kendaraan, shift, dan hari. Arahkan kursor ke bar untuk detail. Garis merah putus = batas ${state.params.jamShift} jam.</p></div></div>
    ${dirtyBanner()}
    <div class="legend"><span><i class="sw" style="background:var(--seg-act)"></i>Aktivitas gudang (loading, BBM, dll.)</span><span><i class="sw" style="background:var(--seg-drive)"></i>Perjalanan</span><span><i class="sw" style="background:var(--seg-drop)"></i>Menurunkan barang</span><span><i class="sw" style="background:var(--seg-pick)"></i>Menaikkan barang</span><span><i class="sw" style="background:var(--seg-wait)"></i>Menunggu store buka</span><span><i class="sw" style="background:var(--brk);outline:1px solid var(--line)"></i>Istirahat</span></div>
    <div class="card gantt-wrap" id="gantt">${svg}</div>`;
}
function splitByBreaks(a, b, brs) {
  let parts = [[a, b]];
  for (const [x, y] of brs) { const np = []; for (const [p, q] of parts) { if (y <= p || x >= q) np.push([p, q]); else { if (x > p) np.push([p, x]); if (y < q) np.push([y, q]); } } parts = np; }
  return parts.filter(([p, q]) => q - p > 0.01);
}
document.addEventListener("mousemove", e => {
  const tg = e.target.closest && e.target.closest("[data-tip]"); const tip = $("#tip");
  if (!tg) { tip.hidden = true; return; }
  tip.innerHTML = tg.getAttribute("data-tip"); tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(window.innerWidth - r.width - 8, e.clientX + 12) + "px";
  tip.style.top = Math.min(window.innerHeight - r.height - 8, e.clientY + 14) + "px";
});

/* ---------- Jarak jalan sebenarnya ----------
   Matriks jarak antar semua titik diambil dari server rute Valhalla (sources_to_targets), tanpa tol dan menghindari
   titik jalan yang diblok. Disimpan di state.jarakJalan (ikut tersimpan ke GitHub) dan di browser ini. Pasangan
   yang gagal diambil memakai perkiraan garis lurus × faktor jarak jalan. */
const JARAK_LS = LS_KEY + "-jarak";
const MAXP = 100; // batas server: "Exceeded max locations: 100" = sumber × tujuan per permintaan
const roadJob = { run: false, done: 0, total: 0, failKey: "", err: "" };
let sharedChecked = false;
function jarakPts() { const G = gatePt(state); return [...new Set(state.stores.filter(s => s.aktif !== false && (s.antaran !== "Ekspedisi" || adaEks(state)) && s.lat != null && s.lng != null && !isNaN(s.lat) && !isNaN(s.lng)).map(s => ptKey(s.lat, s.lng)).concat(G ? [ptKey(G[0], G[1])] : []))]; }
function mergeJarak(src) { // gabungkan matriks lain (cache browser / data bersama) ke state
  src = cleanJarak(src); const cfg = roadCfgKey(state); if (!src || src.cfg !== cfg) return 0;
  let J = state.jarakJalan; if (!J || J.cfg !== cfg) J = state.jarakJalan = { cfg, k: [], d: {}, t: 0 };
  const idx = new Map(J.k.map((k, i) => [k, i])); const at = k => { let i = idx.get(k); if (i == null) { i = J.k.length; J.k.push(k); idx.set(k, i); } return i; };
  let n = 0; for (const key in src.d) { const [a, b] = key.split(":").map(Number); if (src.k[a] == null || src.k[b] == null) continue; const kk = at(src.k[a]) + ":" + at(src.k[b]); if (J.d[kk] == null) { J.d[kk] = src.d[key]; n++; } }
  J.t = Math.max(J.t || 0, src.t || 0); return n;
}
/* Titik store Ekspedisi hanya dilalui kendaraan ekspedisi: pasangan yang perlu jaraknya hanya antar titik ekspedisi
   dan gudang/jalur gudang (store dalam kota <-> store luar kota tidak pernah satu rit). */
function eksKeys() {
  if (!adaEks(state)) return null;
  const eks = new Set(state.stores.filter(s => s.aktif !== false && s.antaran === "Ekspedisi" && s.lat != null).map(s => ptKey(s.lat, s.lng)));
  const hub = new Set(state.stores.filter(s => s.aktif !== false && s.antaran === "Origin" && s.lat != null).map(s => ptKey(s.lat, s.lng)));
  const G = gatePt(state); if (G) hub.add(ptKey(G[0], G[1]));
  return { eks, hub };
}
function jarakMissing() { // pasangan titik (dari -> ke) yang belum punya jarak jalan
  const cfg = roadCfgKey(state), pts = jarakPts(); const J = state.jarakJalan && state.jarakJalan.cfg === cfg ? state.jarakJalan : null;
  const idx = J ? new Map(J.k.map((k, i) => [k, i])) : new Map(); const miss = []; const E = eksKeys();
  const perlu = (a, b) => !E || !(E.eks.has(a) || E.eks.has(b)) || ((E.eks.has(a) || E.hub.has(a)) && (E.eks.has(b) || E.hub.has(b)));
  pts.forEach(a => pts.forEach(b => { if (a === b || !perlu(a, b)) return; const i = idx.get(a), j = idx.get(b); if (i == null || j == null || J.d[i + ":" + j] == null) miss.push([a, b]); }));
  return { pts, miss };
}
const MATRIX_KM = 140; // server matriks menolak pasangan berjarak garis lurus >150 km ("Path distance exceeds the max distance limit")
function saveJarakLocal() { try { localStorage.setItem(JARAK_LS, JSON.stringify(state.jarakJalan || null)); } catch (e) {} }
async function valhallaMatrix(src, tgt) {
  const cfg = blokCfg(); const zona = cfg.nama.flatMap(n => blokTitik[n] || []).slice(-50);
  const loc = k => { const [la, ln] = k.split(",").map(Number); return { lat: la, lon: ln }; };
  const body = Object.assign({ sources: src.map(loc), targets: tgt.map(loc) }, rteOpts(cfg), { units: "kilometers" });
  if (zona.length) body.exclude_locations = zona.map(([la, ln]) => ({ lat: la, lon: ln }));
  const wait = 1100 - (Date.now() - lastRouteReq); if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastRouteReq = Date.now();
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 30000);
  try {
    // GET ?json= (cara yang sama dengan rute di peta, sudah terbukti lolos CORS); blok kecil agar URL tetap pendek
    const r = await fetch("https://valhalla1.openstreetmap.de/sources_to_targets?json=" + encodeURIComponent(JSON.stringify(body)), { signal: ctl.signal });
    let j; try { j = await r.json(); } catch (e) { throw new Error("HTTP " + r.status); } if (costingDitolak(j)) { motoCosting = "auto"; return valhallaMatrix(src, tgt); } if (!j.sources_to_targets) throw new Error(j.error || ("HTTP " + r.status)); return j.sources_to_targets;
  } finally { clearTimeout(to); }
}
async function hitungJarak(manual) {
  if (roadJob.run) return;
  const { pts, miss: miss0 } = jarakMissing(); if (!miss0.length) { if (manual) toast("Semua jarak sudah memakai rute jalan sebenarnya."); return; }
  // pasangan titik ekspedisi (luar kota) atau yang jauh diambil satu per satu lewat server rute (tanpa batas 150 km)
  const E = eksKeys(), kp = k => k.split(",").map(Number);
  const jauh = ([a, b]) => (E && (E.eks.has(a) || E.eks.has(b))) || hav(kp(a), kp(b)) > MATRIX_KM;
  const miss = miss0.filter(x => !jauh(x)), ruteList = miss0.filter(jauh);
  const cfg = roadCfgKey(state); if (!state.jarakJalan || state.jarakJalan.cfg !== cfg) state.jarakJalan = { cfg, k: [], d: {}, t: 0 };
  const J = state.jarakJalan, idx = new Map(J.k.map((k, i) => [k, i])); const at = k => { let i = idx.get(k); if (i == null) { i = J.k.length; J.k.push(k); idx.set(k, i); } return i; };
  // permintaan seminimal mungkin: baris penuh untuk titik baru, sisanya per kolom; tiap permintaan maks. 100 pasangan (batas server publik)
  const bySrc = new Map(); miss.forEach(([a, b]) => { if (!bySrc.has(a)) bySrc.set(a, new Set()); bySrc.get(a).add(b); });
  const full = pts.filter(a => bySrc.has(a) && bySrc.get(a).size > pts.length / 2), fullSet = new Set(full);
  const rest = miss.filter(([a]) => !fullSet.has(a)), blocks = [];
  // blok yang memuat pasangan >MATRIX_KM dipecah lagi (pasangan itu sendiri tidak diminta lewat matriks)
  const aman = (S, T) => { if (!S.length || !T.length) return; if (!S.some(x => T.some(y => x !== y && hav(kp(x), kp(y)) > MATRIX_KM))) { blocks.push([S, T]); return; }
    if (S.length === 1 && T.length === 1) return; if (S.length >= T.length) { const m = S.length >> 1; aman(S.slice(0, m), T); aman(S.slice(m), T); } else { const m = T.length >> 1; aman(S, T.slice(0, m)); aman(S, T.slice(m)); } };
  const chunk = (S, T) => { const tsz = Math.max(1, Math.min(T.length, S.length < 10 ? Math.floor(MAXP / S.length) : 10)); for (let j = 0; j < T.length; j += tsz) { const Tc = T.slice(j, j + tsz), n = Math.max(1, Math.floor(MAXP / Tc.length)); for (let i = 0; i < S.length; i += n) aman(S.slice(i, i + n), Tc); } };
  if (full.length) chunk(full, pts.filter(k => !(E && E.eks.has(k))));
  if (rest.length) chunk([...new Set(rest.map(x => x[0]))], [...new Set(rest.map(x => x[1]))]);
  const wasUnsaved = unsaved; let got = 0, failed = 0;
  Object.assign(roadJob, { run: true, done: 0, total: blocks.length + ruteList.length, err: "" }); roadNote();
  for (const [a, b] of ruteList) {
    try {
      const cfgB = blokCfg(), zona = cfgB.nama.flatMap(n => blokTitik[n] || []).slice(-50), loc = k => { const [la, ln] = kp(k); return { lat: la, lon: ln }; };
      const body = Object.assign({ locations: [loc(a), loc(b)] }, rteOpts(cfgB), { directions_options: { units: "km" } });
      if (zona.length) body.exclude_locations = zona.map(([la, ln]) => ({ lat: la, lon: ln }));
      const j = await valhalla(body);
      if (j && j.trip && j.trip.summary && typeof j.trip.summary.length === "number") { J.d[at(a) + ":" + at(b)] = +j.trip.summary.length.toFixed(2); got++; }
      else { failed++; roadJob.err = String((j && j.error) || "rute tidak ditemukan").slice(0, 120); }
    } catch (e) { failed++; roadJob.err = e.name === "AbortError" ? "server rute tidak menjawab" : String(e.message || e).slice(0, 120); }
    roadJob.done++; roadNote();
  }
  for (const [S, T] of blocks) {
    try {
      const rows = await valhallaMatrix(S, T);
      rows.forEach((row, si) => (row || []).forEach((c, ti) => { if (!c || S[si] === T[ti]) return; if (typeof c.distance === "number" && c.distance >= 0) { J.d[at(S[si]) + ":" + at(T[ti])] = +c.distance.toFixed(2); got++; } }));
    } catch (e) { failed++; roadJob.err = e.name === "AbortError" ? "server rute tidak menjawab" : String(e.message || e).slice(0, 120); }
    roadJob.done++; roadNote();
  }
  J.t = Date.now(); roadJob.run = false;
  if (failed || got < miss0.length) roadJob.failKey = cfg + "|" + pts.length;
  saveJarakLocal();
  if (got) {
    if (plan && !plan.error) runPlan(true); renderTab();
    if (ghToken() && !wasUnsaved) { await commitSave(); }
    else if (ghToken()) { save(); toast("Jarak jalan sudah dipakai. Tekan 💾 Simpan.", 5000); }
    else toast("Plan dihitung ulang dengan jarak jalan (" + got + " pasangan titik).", 4000);
  } else { roadNote(); toast("Jarak jalan belum bisa diambil" + (roadJob.err ? " (" + roadJob.err + ")" : "") + ". Plan memakai perkiraan.", 5000); }
}
function maybeHitungJarak() { // otomatis bila ada pasangan titik yang belum punya jarak jalan
  if (roadJob.run || !sharedChecked || !plan || plan.error) return;
  const { pts, miss } = jarakMissing(); if (!miss.length) return;
  if (roadJob.failKey === roadCfgKey(state) + "|" + pts.length) return; // sudah dicoba dan gagal: tunggu tombol
  hitungJarak(false);
}
function roadNoteHtml() {
  if (roadJob.run) return `<div class="banner info"><span class="spin" aria-hidden="true"></span><div><b>Menghitung jarak jalan sebenarnya…</b> ${roadJob.done}/${roadJob.total} bagian. Plan dihitung ulang setelah selesai.</div></div>`;
  const J = plan && plan.jarak; if (!J) return "";
  const tot = J.real + J.est;
  if (!J.est) return tot ? `<div class="hint" style="margin:-4px 0 12px">🛣 Jarak memakai <b>rute jalan sebenarnya</b> (tanpa tol${blokCfg().nama.length ? ", hindari jalan diblok" : ""}).</div>` : "";
  return `<div class="banner warn"><div><b>${J.real ? fmtNum(J.est) + " dari " + fmtNum(tot) + " perjalanan" : "Jarak"} masih memakai perkiraan</b> (garis lurus × ${fmtNum(+state.params.lalin.faktorJalan || 1.65, 2)}).${roadJob.err ? " Server rute: " + esc(roadJob.err) + "." : ""}</div><button class="btn sm" type="button" id="btnJarak">🛣 Hitung jarak jalan</button></div>`;
}
function roadNote() {
  const el = document.getElementById("roadNote"); if (!el) return;
  el.innerHTML = roadNoteHtml(); const b = document.getElementById("btnJarak"); if (b) b.onclick = () => { roadJob.failKey = ""; hitungJarak(true); };
}
/* ---------- Peta ---------- */
let mapBounds = null, map = null, mapLayer = null, mapDay = "all", mapDrawn = null, tileOk = false, tileErr = 0, useRoad = true;
const osrmCache = {};
try { localStorage.removeItem(LS_KEY + "-osrm"); Object.assign(osrmCache, JSON.parse(localStorage.getItem(LS_KEY + "-rute-tanpa-tol") || "{}")); } catch (e) {}
function ensureMap() {
  if (map || typeof L === "undefined") return;
  const el = $("#map"); el.innerHTML = ""; el.classList.add("map-gray");
  map = L.map(el, { preferCanvas: false, zoomControl: true, zoomSnap: 0.25, zoomDelta: 0.5 }).setView((() => { const D = plan && plan.depot ? plan.depot : state.stores.find(x => x.antaran === "Origin" && x.lat != null) || state.stores.find(x => x.lat != null); return D ? [D.lat, D.lng] : [-5.14, 119.43]; })(), 12);
  if (window.ResizeObserver) { let rt = null; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (!map || tab !== "peta") return; map.invalidateSize(); if (mapBounds && !map._userMoved) map.fitBounds(mapBounds, { padding: [30, 30] }); }, 80); }).observe(el); }
  map.on("dragstart", () => { map._userMoved = true; }); el.addEventListener("wheel", () => { map._userMoved = true; }, { passive: true });
  const tl = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, subdomains: "abc", attribution: "© OpenStreetMap" }).addTo(map);
  tl.on("tileload", () => { if (!tileOk) { tileOk = true; updateMapNote(); } });
  tl.on("tileerror", () => { tileErr++; if (tileErr === 3) updateMapNote(); });
  mapLayer = L.layerGroup().addTo(map);
  setTimeout(updateMapNote, 4000);
}
function updateMapNote() {
  const n = $("#mapNote"); if (!n) return;
  if (!tileOk && tileErr >= 1) n.innerHTML = `<div class="banner info"><div><b>Peta dasar tidak bisa dimuat di sini</b>, rute digambar garis lurus. Untuk peta lengkap buka <a href="${PAGES_URL}" target="_blank" rel="noopener">${PAGES_URL.replace("https://", "")}</a>.</div></div>`;
  else n.innerHTML = "";
}
/* Rute jalan: Valhalla (FOSSGIS) dengan jalan tol DIBLOK (exclude_tolls) — termasuk Tol Reformasi, Tol Ir. Sutami, Tol Pelabuhan. */
function decodePoly6(str) {
  const out = []; let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, sh = 0, r = 0;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
      const d = (r & 1) ? ~(r >> 1) : (r >> 1);
      if (k === 0) lat += d; else lng += d;
    }
    out.push([+(lat / 1e6).toFixed(5), +(lng / 1e6).toFixed(5)]);
  }
  return out;
}
let lastRouteReq = 0;
/* Jalan yang diblok (Parameter): "blok semua tol" + daftar nama jalan. Nama jalan diblok secara adaptif:
   jika rute masih melewati jalan itu, titik-titik di ruas tsb. dikeluarkan (exclude_locations) lalu rute dihitung ulang. Titik yang dipelajari disimpan. */
const blokTitik = {};
try { Object.assign(blokTitik, JSON.parse(localStorage.getItem(LS_KEY + "-blok-titik") || "{}")); } catch (e) {}

function blokCfg() {
  const b = state.params.jalanBlok || {};
  return { tol: true, nama: (b.daftar || []).filter(x => x.aktif !== false && String(x.nama || "").trim()).map(x => normJalan(x.nama)) };
}
function cincin(lat, lng, m) { const dl = m / 111320, dg = m / (111320 * Math.cos(lat * Math.PI / 180)); const r = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * 2 * Math.PI; r.push([+(lng + dg * Math.cos(a)).toFixed(6), +(lat + dl * Math.sin(a)).toFixed(6)]); } return r; }
async function valhalla(body) {
  const wait = 1100 - (Date.now() - lastRouteReq); if (wait > 0) await new Promise(r => setTimeout(r, wait)); // batas pemakaian server publik
  lastRouteReq = Date.now();
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
  try { const r = await fetch("https://valhalla1.openstreetmap.de/route?json=" + encodeURIComponent(JSON.stringify(body)), { signal: ctl.signal }); const j = await r.json();
    if (costingDitolak(j)) { motoCosting = "auto"; const o = body.costing_options[body.costing] || {}; delete o.use_highways; body.costing = "auto"; body.costing_options = { auto: o }; clearTimeout(to); return valhalla(body); }
    return j; }
  finally { clearTimeout(to); }
}
async function osrmRoute(pts) {
  const cfg = blokCfg();
  const key = (cfg.tol ? "T" : "t") + (cfg.nama.length ? "[" + cfg.nama.join("|") + "]" : "") + pts.map(p => p[0].toFixed(5) + "," + p[1].toFixed(5)).join(";");
  if (osrmCache[key]) return osrmCache[key];
  try {
    for (let iter = 0; iter < 5; iter++) {
      const zona = cfg.nama.flatMap(n => blokTitik[n] || []);
      const body = Object.assign({ locations: pts.map(p => ({ lat: p[0], lon: p[1], type: "break" })) }, rteOpts(cfg), { directions_options: { units: "km" } });
      if (zona.length) body.exclude_locations = zona.slice(-50).map(([la, ln]) => ({ lat: la, lon: ln })); // ruas jalan di titik ini dikeluarkan (maks. 50 titik di server publik)
      const j = await valhalla(body);
      if (!j.trip || !j.trip.legs) return null;
      if (cfg.tol && j.trip.summary && j.trip.summary.has_toll) return null; // jangan pernah tampilkan rute lewat tol
      // cek nama jalan yang diblok
      let baru = 0;
      j.trip.legs.forEach(l => {
        const shp = decodePoly6(l.shape);
        (l.maneuvers || []).forEach(m => {
          const nms = (m.street_names || []).map(normJalan);
          const hit = cfg.nama.find(n => nms.some(x => x.includes(n))); if (!hit) return;
          const seg = shp.slice(m.begin_shape_index, m.end_shape_index + 1);
          const inner = seg.length > 2 ? seg.slice(1, -1) : seg; // hindari titik persimpangan
          const step = Math.max(1, Math.floor(inner.length / 3));
          const list = blokTitik[hit] = blokTitik[hit] || [];
          for (let i = 0; i < inner.length; i += step) { const p = inner[i]; if (!list.some(q => Math.abs(q[0] - p[0]) < 2e-4 && Math.abs(q[1] - p[1]) < 2e-4)) { list.push(p); baru++; } }
        });
      });
      if (!baru) {
        const g = j.trip.legs.flatMap(l => decodePoly6(l.shape));
        osrmCache[key] = g;
        persistOsrm();
        return g;
      }
      try { localStorage.setItem(LS_KEY + "-blok-titik", JSON.stringify(blokTitik)); } catch (e) {}
    }
    return null; // masih melewati jalan yang diblok: tampilkan garis lurus
  } catch (e) { return null; }
}
function renderPeta() {
  if (!plan || plan.error) { // belum ada plan / tidak ada kendaraan aktif: semua titik store tetap ditampilkan tanpa rute
    $("#mapTools").innerHTML = ""; $("#mapNote").innerHTML = `<div class="banner bad">${esc(plan ? plan.error : "Belum ada plan. Klik ▶ Buat Plan di kanan atas.")} Peta menampilkan semua titik store aktif tanpa rute.</div>`;
    if (typeof L === "undefined") { $("#mapLegend").innerHTML = ""; return; }
    ensureMap(); mapDrawn = null; setTimeout(() => map && map.invalidateSize(), 60);
    drawPoints(); return;
  }
  if (mapDay !== "all" && !plan.days.includes(+mapDay)) mapDay = "all";
  if (typeof L === "undefined") { $("#mapNote").innerHTML = `<div class="banner bad">Library peta (Leaflet) gagal dimuat. Periksa koneksi internet.</div>`; return; }
  $("#mapTools").innerHTML = (planWeeks && planWeeks.length > 1 ? weekBarHtml() + '<span style="flex-basis:100%"></span>' : "") + `<button type="button" class="dchip big ${mapDay === "all" ? "on" : ""}" data-mday="all">Semua hari</button>` + plan.days.map(d => `<button type="button" class="dchip big ${mapDay === String(d) ? "on" : ""}" data-mday="${d}"><span class="dot" style="background:var(--d${d});margin-right:6px;width:9px;height:9px"></span>${HARI[d]}</button>`).join("") + `<label class="hint" style="display:flex;gap:6px;align-items:center;margin-left:auto"><input type="checkbox" id="useRoad" ${useRoad ? "checked" : ""}> Rute ikuti jalan (hindari jalan yang diblok)</label>`;
  document.querySelectorAll("[data-mday]").forEach(b => b.onclick = () => { mapDay = b.dataset.mday; mapDrawn = null; renderPeta(); });
  $("#useRoad").onchange = e => { useRoad = e.target.checked; mapDrawn = null; renderPeta(); };
  ensureMap();
  setTimeout(() => { const sz = map.getSize(); map.invalidateSize(); const nz = map.getSize(); if (mapBounds && (sz.x !== nz.x || sz.y !== nz.y)) map.fitBounds(mapBounds, { padding: [30, 30] }); }, 60);
  if (!window._mapRs) { window._mapRs = 1; window.addEventListener("resize", () => { if (tab === "peta" && map) map.invalidateSize(); }); }

  const sig = mapDay + "|" + useRoad;
  if (mapDrawn === sig) return;
  mapDrawn = sig;
  drawMap();
}
/* Pindah zona / rute / hari / kendaraan / shift dari Peta Rute (Gandi 2026-11-27).
   Zona: hanya untuk pratinjau zona (belum ada plan). Rute/hari/kendaraan/shift: disimpan sebagai kunci store (store.kunci),
   dipakai saat Buat Plan; kalau kunci membuat store tidak muat (kapasitas, jam, akses), store masuk "belum terlayani" dengan alasannya. */
const stById = id => state.stores.find(x => x.id === id);
function servedDays(id) { return plan && plan.trips ? [...new Set(plan.trips.filter(t => t.stops.some(x => x.store.id === id)).map(t => t.day))] : []; }
function zoneMoveHtml(x, Z) {
  const cur = +x.zonaManual || 0;
  return `<div class="mvbox" data-zsid="${esc(x.id)}"><span class="mvh">Pindah zona</span><span>Ke zona</span><select data-zmv="1"><option value="0" ${!cur ? "selected" : ""}>Otomatis</option>${Z.zones.map(z => `<option value="${z.no}" ${cur === z.no ? "selected" : ""}>Zona ${z.no} (${z.n} store)</option>`).join("")}</select></div>`;
}
function moveHtml(s, days, fromDay) {
  const st = stById(s.id); if (!st || !plan || !plan.trips) return "";
  const k = st.kunci || {};
  const from = fromDay != null ? fromDay : (mapDay !== "all" && days.includes(+mapDay) ? +mapDay : days[0]);
  const ops = Array.isArray(st.hariOperasi) ? st.hariOperasi : [0, 1, 2, 3, 4, 5, 6];
  const dOk = plan.days.filter(d => ops.includes(d) && (d === from || !days.includes(d)));
  const vs = state.vehicles.filter(v => v.aktif !== false && +v.kapasitasKg > 0);
  const maxSh = Math.max(1, ...vs.map(v => +v.maksShift || 1));
  const rutes = plan.trips.filter(t => dOk.includes(t.day));
  const kh = Array.isArray(k.hari) && k.hari.length ? k.hari : null;
  const lockTxt = st.kunci ? "🔒 Terkunci: " + [kh ? "hari " + kh.map(d => HARI[d]).join(", ") : "", k.kendaraan ? (k.kendaraanNama || k.kendaraan) : "", k.shift ? "shift " + k.shift : ""].filter(Boolean).join(" · ") : "Belum dikunci (diatur otomatis).";
  return `<div class="mvbox" data-sid="${esc(s.id)}" data-from="${from ?? ""}" data-days="${days.join(",")}">
<span class="mvh">Pindah rute / hari / kendaraan / shift</span>
<span>Rute</span><select data-mvsel="rute"><option value="">— pilih rute —</option>${rutes.map(t => `<option value="${t.day}|${esc(t.veh.id)}|${t.shift}">${HARI[t.day]} · ${esc(vehLabel(t.veh))} · Shift ${t.shift} (${t.stops.length} store)</option>`).join("")}</select>
<span>Hari${from != null && days.length > 1 ? " (kunjungan " + HARI[from] + ")" : ""}</span><select data-mvsel="hari"><option value="">Bebas</option>${dOk.map(d => `<option value="${d}" ${kh && kh.includes(d) && (days.length < 2 || d === from) ? "selected" : ""}>${HARI[d]}</option>`).join("")}</select>
<span>Kendaraan</span><select data-mvsel="kendaraan"><option value="">Bebas</option>${vs.map(v => `<option value="${esc(v.id)}" ${k.kendaraan === v.id ? "selected" : ""}>${esc(vehLabel(v))}</option>`).join("")}</select>
<span>Shift</span><select data-mvsel="shift"><option value="">Bebas</option>${Array.from({ length: maxSh }, (_, i) => `<option value="${i + 1}" ${+k.shift === i + 1 ? "selected" : ""}>Shift ${i + 1}</option>`).join("")}</select>
<span class="mvnote">${lockTxt}</span>
<span class="mvbtn"><button type="button" class="btn sm primary" data-mvgo="1">Pindahkan & buat ulang plan</button>${st.kunci ? '<button type="button" class="btn sm" data-mvfree="1">Lepas kunci</button>' : ""}</span></div>`;
}
function afterMove(ids) {
  save(); runPlan(true); if (!plan || plan.error) { renderTab(); return; }
  const bad = []; (planWeeks || [plan]).forEach(P => (P.unserved || []).forEach(u => { if (ids.includes(u.store.id)) bad.push(HARI[u.day] + ": " + u.reason); }));
  const nm = ids.map(i => (stById(i) || {}).nama).join(", ");
  if (bad.length) toast("⚠ " + nm + " tidak bisa dilayani sesuai pindahan: " + [...new Set(bad)].join("; ") + ". Ubah pilihan atau lepas kunci.", 9000);
  else toast("✓ " + nm + " dipindah. Plan dibuat ulang; tekan 💾 Simpan agar tersimpan.", 5000);
  renderTab();
}
document.addEventListener("change", e => {
  const zs = e.target.closest("[data-zmv]");
  if (zs) { const st = stById(zs.closest("[data-zsid]").dataset.zsid); if (!st) return; const v = +zs.value; if (v) st.zonaManual = v; else delete st.zonaManual; save(); if (map) map.closePopup(); drawPoints(); toast(v ? st.nama + " dipindah ke zona " + v + ". Tekan 💾 Simpan agar tersimpan." : st.nama + " kembali ke zona otomatis."); return; }
  const r = e.target.closest('[data-mvsel="rute"]'); if (!r || !r.value) return;
  const box = r.closest(".mvbox"), [d, vid, sh] = r.value.split("|");
  box.querySelector('[data-mvsel="hari"]').value = d; box.querySelector('[data-mvsel="kendaraan"]').value = vid; box.querySelector('[data-mvsel="shift"]').value = sh;
});
document.addEventListener("click", e => {
  if (e.target.closest("[data-zreset]")) { state.stores.forEach(x => delete x.zonaManual); save(); drawPoints(); toast("Semua zona kembali otomatis."); return; }
  if (e.target.closest("[data-unlockall]")) { const ids = state.stores.filter(x => x.kunci).map(x => x.id); state.stores.forEach(x => delete x.kunci); if (map) map.closePopup(); afterMove(ids); return; }
  const go = e.target.closest("[data-mvgo],[data-mvfree]"); if (!go) return;
  const box = go.closest(".mvbox"), st = stById(box.dataset.sid); if (!st) return;
  if (go.dataset.mvfree) delete st.kunci;
  else {
    const val = n => box.querySelector(`[data-mvsel="${n}"]`).value;
    const k = {}, hd = val("hari"), vid = val("kendaraan"), sh = val("shift");
    if (hd !== "") {
      const days = box.dataset.days ? box.dataset.days.split(",").map(Number) : [], from = box.dataset.from === "" ? null : +box.dataset.from;
      const f = Math.max(1, Math.round(+st.frek || 1));
      let set = f > 1 ? days.filter(d => d !== from).concat([+hd]) : [+hd];
      set = [...new Set(set)].sort((a, b) => a - b); if (set.length < f && f > 1) set = null; // kunjungan lain belum terjadwal: hari dibiarkan bebas
      if (set) k.hari = set;
    }
    if (vid) { const v = state.vehicles.find(x => x.id === vid); k.kendaraan = vid; k.kendaraanNama = v ? vehLabel(v) : vid; }
    if (sh) k.shift = +sh;
    if (Object.keys(k).length) st.kunci = k; else delete st.kunci;
  }
  if (map) map.closePopup();
  afterMove([st.id]);
});
const zoneColor = n => ["#2563eb", "#e11d48", "#16a34a", "#9333ea", "#ea8c00", "#0891b2", "#be185d", "#4d7c0f", "#7c3aed", "#c2410c"][(n - 1) % 10];
function drawPoints() {
  if (!map) return;
  if (!mapLayer) mapLayer = L.layerGroup().addTo(map);
  mapLayer.clearLayers();
  const bounds = [];
  const D = state.stores.find(x => x.antaran === "Origin" && x.aktif !== false && x.lat != null);
  const st = state.stores.filter(x => x.aktif !== false && x.antaran !== "Origin" && x.antaran !== "Ekspedisi" && x.lat != null && x.lng != null);
  // zona pratinjau: dikelompokkan per kedekatan, muatan tiap zona seimbang, 1 zona = 1 hari distribusi (tanpa kendaraan)
  let Z = null; try { Z = zonePreview(state); } catch (e) { console.error(e); }
  st.forEach(x => {
    bounds.push([x.lat, x.lng]);
    const zn = Z ? Z.byStore[x.id] : null;
    const col = zn ? zoneColor(zn) : "#6b7280";
    L.marker([x.lat, x.lng], { icon: L.divIcon({ html: `<div class="storepin" style="background:${col}"></div>`, className: "", iconSize: [12, 12] }) }).addTo(mapLayer)
      .bindPopup(`<b>${esc(x.nama)}</b><br>${esc([x.alamat, x.kota].filter(Boolean).join(", "))}<br>${fmtNum(x.beratKg)} kg · ${x.loading === "Menaikkan" ? "Menaikkan barang" : "Menurunkan barang"}${zn ? "<br>Zona " + zn + (+x.zonaManual === zn ? " 🔒 (dipindah manual)" : "") : ""}<br><i>Belum ada rute</i>${Z ? zoneMoveHtml(x, Z) : ""}`);
  });
  if (D) { bounds.push([D.lat, D.lng]); L.marker([D.lat, D.lng], { icon: L.divIcon({ html: '<div class="depotpin"><span>G</span></div>', className: "", iconSize: [22, 22] }), zIndexOffset: 1000 }).addTo(mapLayer).bindPopup(`<b>${esc(D.nama)}</b><br>Origin / gudang`); }
  $("#mapLegend").innerHTML = Z ? Z.zones.map(z => `<span><i class="sw" style="background:${zoneColor(z.no)}"></i>Zona ${z.no} · ${z.n} store · ${fmtNum(z.kg)} kg</span>`).join("") + (Z.zones.some(z => z.manual) ? `<span>🔒 ${Z.zones.reduce((a, z) => a + z.manual, 0)} store dipindah manual <button type="button" class="btn sm" data-zreset="1">Kembalikan otomatis</button></span>` : "") + `<span class="hint help">Klik titik untuk pindah zona. Zona dibuat dari titik terdekat, ±${fmtNum(Z.target, Z.target % 1 ? 1 : 0)} store per zona.</span>` : `<span><i class="sw" style="background:#6b7280;border-radius:50%;width:10px;height:10px"></i>Store aktif, belum ada rute (${st.length})</span>`;
  mapBounds = bounds.length > 1 ? bounds : null; map._userMoved = false;
  if (mapBounds) map.fitBounds(mapBounds, { padding: [30, 30] });
}
async function drawMap() {
  const sig = mapDrawn;
  mapLayer.clearLayers();
  const d0 = plan.depot;
  const trips = plan.trips.filter(t => mapDay === "all" || String(t.day) === mapDay);
  const bounds = [[d0.lat, d0.lng]];
  const legend = [];
  const visitDays = {};
  trips.forEach((t, i) => t.stops.forEach((s, k) => { (visitDays[s.store.id] = visitDays[s.store.id] || { s: s.store, list: [] }).list.push({ t, k, i }); }));
  // garis rute
  const lines = [];
  trips.forEach((t, i) => {
    const col = mapDay === "all" ? dayColor(t.day) : tripColor(t, i);
    const pulang = !isEksVeh(t.veh); // ekspedisi selesai di store terakhir
    const pts = [[d0.lat, d0.lng]].concat(gatePt(state) ? [gatePt(state)] : [], t.stops.map(s => [s.store.lat, s.store.lng]), pulang && gatePt(state) ? [gatePt(state)] : [], pulang ? [[d0.lat, d0.lng]] : []);
    pts.forEach(p => bounds.push(p));
    const dash = t.shift > 1 || t.rit > 1 ? "8 6" : null;
    const pl = L.polyline(pts, { color: col, weight: mapDay === "all" ? 3 : 4, opacity: .85, dashArray: dash }).addTo(mapLayer);
    pl.bindTooltip(`${HARI[t.day]} · ${esc(vehLabel(t.veh))} · Shift ${t.shift}${t.rit ? " · Rit " + t.rit : ""}`, { sticky: true });
    lines.push({ pl, pts, t });
    if (mapDay !== "all") legend.push(`<span><i class="sw" style="background:${col}"></i>${esc(vehLabel(t.veh))} · Shift ${t.shift}${t.rit ? " · Rit " + t.rit : ""} (${t.stops.length} titik, ${fmtNum(t.km, 1)} km)</span>`);
  });
  if (mapDay === "all") plan.days.forEach(d => legend.push(`<span><i class="sw" style="background:${dayColor(d)}"></i>${HARI[d]}</span>`));
  legend.push(`<span><i class="sw" style="background:none;border-top:2px dashed var(--muted);height:0;width:18px"></i>Shift 2 dst.</span>`);
  // titik store
  Object.values(visitDays).forEach(({ s, list }) => {
    const days = [...new Set(list.map(x => x.t.day))];
    let html;
    if (mapDay === "all") { const col = days.length > 1 ? "#17201d" : dayColor(days[0]); html = `<div class="storepin" style="background:${col}"></div>`; }
    else { const x = list[0]; html = `<div class="seqpin" style="background:${tripColor(x.t, x.i)}">${x.k + 1}</div>`; }
    if (stById(s.id) && stById(s.id).kunci) html = `<div style="position:relative">${html}<span class="lockbadge">🔒</span></div>`;
    const icon = L.divIcon({ html, className: "", iconSize: mapDay === "all" ? [12, 12] : [18, 18] });
    L.marker([s.lat, s.lng], { icon }).addTo(mapLayer).bindPopup(`<b>${esc(s.nama)}</b><br>${esc([s.alamat, s.kota].filter(Boolean).join(", "))}<br>${fmtNum(s.beratKg)} kg · ${s.loading === "Menaikkan" ? "Menaikkan barang" : "Menurunkan barang"}<br>Hari: ${days.map(d => HARI[d]).join(", ")}<br>${list.map(x => HARI[x.t.day] + ": " + esc(vehLabel(x.t.veh)) + " · Shift " + x.t.shift).join("<br>")}<br>Buka ${esc(s.buka || "-")}–${esc(s.tutup || "-")}${moveHtml(s, servedDays(s.id))}`);
  });
  // store yang belum terlayani tetap tampil di peta (penanda merah bergaris, tanpa garis rute)
  const unG = {};
  (plan.unserved || []).filter(u => u.store && u.store.lat != null && (mapDay === "all" || String(u.day) === mapDay)).forEach(u => { (unG[u.store.id] = unG[u.store.id] || { s: u.store, list: [] }).list.push(u); });
  Object.values(unG).forEach(({ s, list }) => {
    bounds.push([s.lat, s.lng]);
    L.marker([s.lat, s.lng], { icon: L.divIcon({ html: '<div class="unpin">!</div>', className: "", iconSize: [18, 18] }), zIndexOffset: 500 }).addTo(mapLayer)
      .bindPopup(`<b>${esc(s.nama)}</b><br><span style="color:var(--bad)"><b>Belum terlayani</b></span><br>${list.map(u => esc(HARI[u.day]) + ": " + esc(u.reason || "")).join("<br>")}<br>${fmtNum(s.beratKg)} kg · ${s.loading === "Menaikkan" ? "Menaikkan barang" : "Menurunkan barang"}${moveHtml(s, servedDays(s.id), list[0].day)}`);
  });
  const nLock = state.stores.filter(x => x.kunci).length;
  if (nLock) legend.push(`<span>🔒 ${nLock} store dikunci <button type="button" class="btn sm" data-unlockall="1">Lepas semua kunci</button></span>`);
  if (Object.keys(unG).length) legend.push(`<span><i class="sw" style="background:#fff;border:2px dashed var(--bad);border-radius:50%;width:10px;height:10px"></i>Belum terlayani (${Object.keys(unG).length})</span>`);
  L.marker([d0.lat, d0.lng], { icon: L.divIcon({ html: '<div class="depotpin"><span>G</span></div>', className: "", iconSize: [22, 22] }), zIndexOffset: 1000 }).addTo(mapLayer).bindPopup(`<b>${esc(d0.nama)}</b><br>Origin / gudang`);
  if (mapDay === "all") legend.push(`<span><i class="sw" style="background:#17201d;border-radius:50%;width:10px;height:10px"></i>Store dikunjungi &gt;1 hari</span>`);
  $("#mapLegend").innerHTML = legend.join("");
  mapBounds = bounds.length > 1 ? bounds : null; map._userMoved = false;
  if (mapBounds) map.fitBounds(mapBounds, { padding: [30, 30] });
  // rute jalan (bertahap)
  if (useRoad) {
    for (const ln of lines) {
      if (mapDrawn !== sig) return;
      const g = await osrmRoute(ln.pts);
      if (mapDrawn !== sig) return;
      if (g) ln.pl.setLatLngs(g); else break;
    }
  }
}

/* ---------- Unduhan ---------- */
let dlApi;
async function saveFile(name, data, mime) {
  if (window.claude && window.claude.use) {
    if (dlApi === undefined) { try { dlApi = await window.claude.use("downloads"); } catch (e) { dlApi = null; } }
    if (dlApi) { try { await dlApi.save({ filename: name, data }); return; } catch (e) { if (e && e.code === "declined") return; toast("Unduhan gagal: " + (e && e.message || e)); return; } }
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || "application/octet-stream" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function stamp() { const d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
function exportExcel() {
  if (typeof XLSX === "undefined") { toast("Library Excel gagal dimuat."); return; }
  if (!plan || plan.error) { toast("Belum ada plan. Klik ▶ Buat Plan dulu.", 3500); return; }
  if (plan.error) { toast(plan.error); return; }
  const wb = XLSX.utils.book_new();
  const WK = planWeeks && planWeeks.length > 1 ? planWeeks.filter(P => P && !P.error) : [plan], multi = WK.length > 1;
  const H0 = multi ? ["Minggu"] : [], pre = P => multi ? [weekLabel(P.week)] : [];
  const ring = [[...H0, "Hari", "Kendaraan", "Plat", "Shift", "Mulai shift", "Berangkat", "Kembali", "Durasi (jam)", "Jumlah titik", "Muatan diantar (kg)", "Muatan (ton)", "Kapasitas (kg)", "Isi muatan (%)", "Dinaikkan (kg)", "Jarak (km)", "Rute", "Link Google Maps"]];
  WK.forEach(P => P.trips.forEach(t => ring.push([...pre(P), HARI[t.day], t.veh.jenis, t.veh.plat, t.shift, fmtJam(t.shiftStart), fmtJam(t.dep), fmtJam(t.ret), +(t.dur / 60).toFixed(2), t.stops.length, Math.round(t.kgDel), +(t.kgDel / 1000).toFixed(2), +t.veh.kapasitasKg, Math.round(t.kgDel / t.veh.kapasitasKg * 100), Math.round(t.kgPick), +t.km.toFixed(1), t.stops.map(s => s.store.nama).join(" > "), gmapsLink(t)])));
  const det = [[...H0, "Hari", "Kendaraan", "Plat", "Shift", "Urutan", "Store", "Alamat", "Kota/Kabupaten", "Kegiatan", "Berat (kg)", "Berat (ton)", "Jarak dari titik sebelumnya (km)", "Waktu tempuh (menit)", "Jam berangkat", "Jam tiba", "Mulai bongkar/muat", "Jam selesai", "Istirahat terpotong (menit)", "Tunggu buka (menit)", "Jam buka", "Latitude", "Longitude"]];
  WK.forEach(P => P.trips.forEach(t => { t.stops.forEach((s, i) => det.push([...pre(P), HARI[t.day], t.veh.jenis, t.veh.plat, t.shift, i + 1, s.store.nama, s.store.alamat || "", s.store.kota || "", s.store.loading === "Menaikkan" ? "Menaikkan barang" : "Menurunkan barang", +s.store.beratKg, +(s.store.beratKg / 1000).toFixed(3), +s.km.toFixed(1), Math.round(s.drive), fmtJam(s.depart), fmtJam(s.arr), fmtJam(s.start), fmtJam(s.fin), Math.round(s.brk), Math.round(s.wait), (s.store.buka || "") + "-" + (s.store.tutup || ""), s.store.lat, s.store.lng])); det.push([...pre(P), HARI[t.day], t.veh.jenis, t.veh.plat, t.shift, "↩", "Kembali ke " + plan.depot.nama, "", "", "Kembali ke gudang", "", "", +t.backKm.toFixed(1), Math.round(t.backMin), fmtJam(t.backDep), fmtJam(t.ret), "", "", Math.round(t.backBrk), "", "", P.depot.lat, P.depot.lng]); }));
  const gan = [[...H0, "Hari", "Kendaraan", "Plat", "Shift", "Kegiatan", "Jenis", "Mulai", "Selesai", "Durasi (menit)"]];
  WK.forEach(P => P.trips.forEach(t => t.segs.forEach(s => gan.push([...pre(P), HARI[t.day], t.veh.jenis, t.veh.plat, t.shift, s.label, s.type, fmtJam(s.start), fmtJam(s.end), Math.round(s.end - s.start)]))));
  const veh = [["Jenis", "Plat", "Kapasitas (kg)", "Kapasitas (ton)", "Kecepatan (km/jam)", "Maks shift/hari", "Maks km/rit", "Maks radius dari gudang (km)", "Hari aktif distribusi", "Aktif"]];
  state.vehicles.forEach(v => veh.push([v.jenis, v.plat, +v.kapasitasKg, +(v.kapasitasKg / 1000).toFixed(2), +v.kecepatan > 0 ? +v.kecepatan : +state.params.kecepatan || 40, +v.maksShift, +v.maksKmRit > 0 ? +v.maksKmRit : "Bebas", +v.maksRadiusKm > 0 ? +v.maksRadiusKm : "Bebas", hariAktifLabel(v), v.aktif !== false ? "Ya" : "Tidak"]));
  const sto = storeRows();
  const par = [["Parameter", "Nilai"], ["Jam kerja per shift (jam)", state.params.jamShift], ["Kecepatan rata-rata kendaraan (km/jam)", +state.params.kecepatan || 40], ["Optimasi", state.params.optimasiMendalam !== false ? "Aktif, tingkat " + (state.params.tingkatOptimasi || "sedang") : "Tidak aktif"], ["Rit rapat", state.params.ritRapat && state.params.ritRapat.aktif ? "Aktif, batas " + (state.params.ritRapat.km || 5) + " km antar store" : "Tidak aktif"], ["Jam mulai aktivitas", state.params.jamMulai], ["Rasio waktu loading/unloading store (kg/menit)", state.params.rasioKgMenit], ["Rasio waktu loading/unloading gudang (kg/menit)", state.params.rasioGudangKgMenit || state.params.rasioKgMenit], ["Hari distribusi", HARI.filter((h, d) => state.params.hari[d]).join(", ")], [], ["Aktivitas", "Durasi (menit)", "Hari", "Waktu pelaksanaan", "Berlaku", "Masuk jam shift"]];
  par.push(["Menaikkan/menurunkan barang di gudang", "Otomatis: muatan rit ÷ rasio loading/unloading", "Setiap hari", "Sebelum berangkat / setelah pulang", "Setiap rit", "Ya"]);
  state.params.aktivitas.forEach(a => par.push([a.nama, a.durasi, HARI3.filter((h, d) => a.hari[d]).join(", "), a.waktu === "setelah" ? "Setelah kembali ke gudang" : "Sebelum berangkat", a.berlaku === "shift1" ? "Shift 1 saja" : "Setiap shift", a.dihitung ? "Ya" : "Tidak"]));
  // (pengaturan prioritas solar & fairness dihapus atas permintaan Gandi)
  { const J = state.params.jalurGudang || {}, g = parseKoordinat(state.params.titikGudang); par.push([], ["Jalur keluar/masuk gudang", state.params.titikGudang ? [J.alamat, J.kota].filter(Boolean).join(", ") || "Diisi" : "Bebas"]); if (g && g.lat != null) par.push(["Koordinat jalur", g.lat + ", " + g.lng]); }
  { const F = state.params.fairness || {}; par.push([], ["Fairness", F.aktif ? "Aktif, tingkat " + (F.tingkat || "sedang") + " (" + [F.jam !== false && "waktu", F.km !== false && "jarak", F.toko !== false && "jumlah tugas", F.antarShift !== false && "antar shift"].filter(Boolean).join(", ") + ")" : "Tidak aktif"]); }
  par.push([], ["Jalan yang diblok", ""], ["Blok semua jalan tol", "Ya (motor)"]);
  state.params.jalanBlok.daftar.forEach(j => par.push([j.nama, j.aktif !== false ? "Aktif" : "Nonaktif"]));
  par.push([], ["Jam istirahat", "Hari"]);
  HARI.forEach((h, d) => par.push([(state.breaks[d] || []).map(b => b.mulai + "-" + b.selesai).join(", ") || "-", h]));
  if (multi) par.push([], ["Siklus (minggu)", WK.length]);
  const UN = WK.flatMap(P => P.unserved.map(u => [u.store.nama, (multi ? weekLabel(P.week) + " · " : "") + HARI[u.day], u.reason]));
  if (UN.length) { par.push([], ["Belum terlayani", "Hari", "Alasan"]); UN.forEach(r => par.push(r)); }
  { const EK = adaEks(state) ? [] : state.stores.filter(s => s.aktif !== false && s.antaran === "Ekspedisi"); if (EK.length) { par.push([], ["Dikirim ekspedisi (tidak masuk rute armada)", "Berat (kg)"]); EK.forEach(s => par.push([s.nama, +s.beratKg || 0])); } }
  const VS = vehSummary(multi ? Object.assign({}, plan, { trips: WK.flatMap(P => P.trips) }) : plan);
  const vs = [["Jenis kendaraan", "Plat", "Total rit", "Total kunjungan", "Muatan diantar (kg)", "Muatan diantar (ton)", "Muatan dinaikkan (kg)", "Muatan dinaikkan (ton)", "Jarak tempuh (km)", "Total jam kerja", "% jam kerja (thd " + state.params.jamShift + " jam/shift)", "% muatan"]];
  const vsRow = (j, p, r) => [j, p, r.rit, r.kunj, Math.round(r.del), +(r.del / 1000).toFixed(2), Math.round(r.pick), +(r.pick / 1000).toFixed(2), +r.km.toFixed(1), +r.jam.toFixed(2), Math.round(r.jamPct * 100), Math.round(r.muatPct * 100)];
  VS.rows.forEach(r => vs.push(vsRow(r.v.jenis, r.v.plat, r)));
  vs.push(vsRow("TOTAL", "", VS.total));
  const add = (name, aoa, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = widths.map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
  if (multi) { const wk = [["Minggu", "Rit", "Kunjungan", "Jarak (km)", "Jam kerja", "Belum terlayani"]]; WK.forEach(P => { const t = weeksTotal([P]); wk.push([weekLabel(P.week), t.rit, t.kunj, +t.km.toFixed(1), +t.jam.toFixed(1), t.un]); }); const T = weeksTotal(WK); wk.push(["TOTAL SIKLUS", T.rit, T.kunj, +T.km.toFixed(1), +T.jam.toFixed(1), T.un]); add("Ringkasan per Minggu", wk, [30, 8, 11, 12, 11, 15]); }
  add("Ringkasan Kendaraan", vs, [16, 12, 9, 13, 16, 16, 18, 18, 15, 13, 22, 10]);
  add("Ringkasan Rit", ring, [...(multi ? [26] : []), 9, 12, 12, 6, 10, 10, 10, 10, 10, 14, 10, 12, 10, 12, 10, 80, 40]);
  add("Detail Rute", det, [...(multi ? [26] : []), 9, 12, 12, 6, 7, 34, 20, 18, 10, 10, 14, 12, 12, 9, 12, 10, 12, 12, 12, 11, 11]);
  add("Gantt", gan, [...(multi ? [26] : []), 9, 12, 12, 6, 44, 10, 8, 8, 10]);
  add("Kendaraan", veh, [12, 14, 14, 14, 16, 14, 8]);
  add("Store", sto, [8, 34, 22, 40, 11, 11, 8, 8, 10, 10, 9, 10, 18, 16]);
  add("Parameter", par, [40, 18, 30, 14, 14]);
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  saveFile("Plan_Distribusi_" + stamp() + ".xlsx", new Uint8Array(out), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
const STORE_HEAD = ["Aktif", "Nama store", "Alamat", "Kota/Kabupaten", "Link maps", "Latitude", "Longitude", "Jam buka", "Jam tutup", "Berat (kg)", "Berat (ton)", "Frekuensi kirim", "Jenis antaran", "Jenis loading", "Hari beroperasi", "Minggu kirim ke", "Akses kendaraan", "Prioritas"];
function storeRows() {
  const rows = [["No", ...STORE_HEAD]];
  state.stores.forEach((s, n) => rows.push([n + 1, s.aktif !== false ? "Ya" : "Tidak", s.nama, s.alamat || "", s.kota || "", s.link || "", s.lat, s.lng, s.buka, s.tutup, +s.beratKg || 0, +((+s.beratKg || 0) / 1000).toFixed(3), (s.antaran === "Origin" ? "" : frekText(s)), s.antaran, s.loading === "Menaikkan" ? "Menaikkan barang" : "Menurunkan barang", ((s.hariOperasi || []).length === 7 ? "Setiap hari" : (s.hariOperasi || []).map(d => HARI3[d]).join(", ")), periodeOf(s) > 1 ? (s.mingguKe || "Otomatis") : "", s.antaran === "Origin" ? "" : (aksesList(s.akses).join(", ") || "Semua"), s.antaran === "Origin" ? "" : (s.prioritas || "Normal")]));
  return rows;
}
function parseNum(v, coord) {
  if (typeof v === "number") return v;
  let s = String(v ?? "").trim().replace(/\s|kg/gi, ""); if (!s) return NaN;
  if (coord) return parseFloat(s.replace(",", "."));
  if (s.includes(".") && s.includes(",")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return parseFloat(s);
}
const normNama = n => String(n || "").toLowerCase().replace(/\s+/g, " ").trim();
function storeTemplate() {
  if (typeof XLSX === "undefined") return toast("Library Excel gagal dimuat.");
  const wb = XLSX.utils.book_new();
  const contoh = [
    ["Ya", "Gudang Utama", "", "", "https://www.google.com/maps/place/@-5.1019978,119.4786111,17z", "", "", "06:00", "23:00", 0, "", "", "Origin", "Menurunkan barang", "Setiap hari", "", ""],
    ["Ya", "Store A", "", "", "https://www.google.com/maps/place/@-5.1631663,119.4525599,17z", "", "", "08:00", "21:00", 950, "", "2x seminggu", "Tujuan", "Menurunkan barang", "Sen, Sel, Rab, Kam, Jum", "", "Semua"],
    ["Ya", "Produksi", "", "", "", -5.1169668, 119.5093495, "07:00", "22:00", 1500, "", "5x seminggu", "Tujuan", "Menaikkan barang", "Sen, Sel, Rab, Kam, Jum, Sab", "", "Semua"],
    ["Ya", "Store B", "", "", "https://www.google.com/maps/place/@-5.135,119.43,17z", "", "", "08:00", "21:00", 400, "", "1x 2 minggu", "Tujuan", "Menurunkan barang", "Setiap hari", "Otomatis", (jenisKendaraan().slice(-1)[0] || "Motor Box")]];
  const ws = XLSX.utils.aoa_to_sheet([STORE_HEAD, ...contoh]);
  ws["!cols"] = STORE_HEAD.map(h => ({ wch: /Nama|Alamat|Link/.test(h) ? 30 : 16 }));
  XLSX.utils.book_append_sheet(wb, ws, "Store");
  addPetunjukStore(wb);
  saveFile("Template_Store.xlsx", new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array" })), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
function storeDownload() {
  if (typeof XLSX === "undefined") return toast("Library Excel gagal dimuat.");
  if (!state.stores.length) return toast("Belum ada data store.");
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(storeRows());
  ws["!cols"] = [{ wch: 5 }, ...STORE_HEAD.map(h => ({ wch: /Nama|Alamat|Link/.test(h) ? 30 : 16 }))];
  ws["!autofilter"] = { ref: "A1:" + XLSX.utils.encode_col(STORE_HEAD.length) + "1" };
  XLSX.utils.book_append_sheet(wb, ws, "Store");
  addPetunjukStore(wb);
  saveFile("Data_Store_" + stamp() + ".xlsx", new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array" })), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  toast(state.stores.length + " store diunduh");
}
function addPetunjukStore(wb) {
  const pet = [["Kolom", "Keterangan"],
    ["Nama store", "Wajib. Kunci pencocokan: nama yang sama (huruf besar/kecil & spasi diabaikan) akan MEMPERBARUI store yang sudah ada."],
    ["Link maps", "Link titik Google Maps (URL lengkap). Latitude/longitude & alamat terisi otomatis dari link."],
    ["Alamat, Kota/Kabupaten", "Boleh dikosongkan; diisi otomatis dari koordinat setelah upload."],
    ["Latitude, Longitude", "Opsional bila Link maps diisi."],
    ["Jam buka, Jam tutup", "Format JJ:MM, mis. 08:00."],
    ["Berat (kg)", "Muatan per kunjungan."],
    ["Frekuensi kirim", "1x seminggu s/d 7x seminggu, atau 1x 2 minggu, 1x 3 minggu, 1x 4 minggu, 1x 5 minggu. Kosong = 1x seminggu (Origin = tidak dikirim)."],
    ["Minggu kirim ke", "Hanya untuk 1x 2–5 minggu: minggu ke berapa dalam siklus store dikirim (1 = minggu pertama). Kosong / Otomatis = dibagi rata agar beban tiap minggu seimbang."],
    ["Jenis antaran", "Tujuan, Ekspedisi (diantar kendaraan berjenis Ekspedisi; tanpa kendaraan itu tidak masuk plan), atau Origin (gudang asal)."],
    ["Jenis loading", "Menurunkan barang atau Menaikkan barang."],
    ["Hari beroperasi", "Hari store buka/menerima kiriman, mis. Sen, Sel, Rab, Kam, Jum. Kosong atau \"Setiap hari\" = semua hari. Hari kirim dipilih otomatis di antara hari ini sesuai frekuensi."],
    ["Akses kendaraan", "Jenis kendaraan yang boleh melayani store, dipisah koma, mis. Motor Box atau Motor Box, Motor Roda Tiga. Kosong / \"Semua\" = semua kendaraan. Jenis yang tersedia: " + (jenisKendaraan().join(", ") || "-") + "."],
    ["Prioritas", "Tinggi, Normal, atau Rendah. Kosong = Normal. Bila armada tidak cukup, store Tinggi dilayani lebih dulu dan store Rendah yang pertama dilepas."],
    ["", ""],
    ["Aturan upload", "Store yang sama = diperbarui dengan data terbaru. Store baru = ditambahkan. Store yang tidak ada di file = tetap ada (tidak dihapus). Sel kosong tidak menimpa data lama."]];
  const wp = XLSX.utils.aoa_to_sheet(pet); wp["!cols"] = [{ wch: 24 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wp, "Petunjuk");
}
function importStores(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const wb = XLSX.read(new Uint8Array(rd.result), { type: "array" });
      const sh = wb.SheetNames.find(n => /store/i.test(n)) || wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sh], { header: 1, raw: true, defval: "" });
      if (!rows.length) throw new Error("file kosong");
      const head = rows[0].map(h => String(h).toLowerCase());
      const col = (...keys) => head.findIndex(h => keys.some(k => h.includes(k)));
      const c = { aktif: col("aktif"), nama: col("nama"), alamat: col("alamat"), kota: col("kota", "kabupaten"), link: col("link", "maps", "url"), lat: col("lat"), lng: col("long", "lng", "lon"), buka: col("buka", "mulai"), tutup: col("tutup"), kg: col("kg", "berat", "muatan"), frek: col("frek"), antaran: col("antaran", "jenis antar"), loading: col("loading"), hari: col("hari"), mgg: col("minggu kirim", "minggu ke"), akses: col("akses"), prio: col("prioritas") };
      if (c.nama < 0) throw new Error("kolom \"Nama store\" tidak ditemukan");
      const cell = (r, k) => c[k] >= 0 ? r[c[k]] : "";
      const has = (r, k) => c[k] >= 0 && String(r[c[k]] ?? "").trim() !== "";
      const normT = v => { if (typeof v === "number" && v >= 0 && v < 1.0001) v = fmtJam(Math.min(1439, Math.round(v * 1440))); const m = toMin(v); return m == null ? "" : fmtJam(m); };
      const byName = new Map(); state.stores.forEach((s, i) => { const k = normNama(s.nama); if (!byName.has(k)) byName.set(k, i); });
      const touched = new Set(); let upd = 0, add = 0, badKoord = 0; const tanpaKoord = []; const added = []; const geo = [];
      for (const r of rows.slice(1)) {
        const nama = String(cell(r, "nama") || "").trim(); if (!nama) continue;
        const key = normNama(nama);
        let idx = byName.get(key), s;
        const baru = idx == null;
        if (baru) { s = { id: uid("s"), aktif: true, nama, alamat: "", kota: "", link: "", lat: null, lng: null, buka: "08:00", tutup: "21:00", beratKg: 0, frek: 1, antaran: "Tujuan", loading: "Menurunkan", hariOperasi: [0, 1, 2, 3, 4, 5, 6] }; state.stores.push(s); idx = state.stores.length - 1; byName.set(key, idx); add++; added.push(idx); }
        else { s = state.stores[idx]; if (!touched.has(idx) && !added.includes(idx)) upd++; }
        touched.add(idx);
        if (has(r, "aktif")) s.aktif = !/^(tidak|no|0|false|n)$/i.test(String(cell(r, "aktif")).trim());
        if (has(r, "antaran")) s.antaran = /orig/i.test(cell(r, "antaran")) ? "Origin" : /eksped|expedi/i.test(cell(r, "antaran")) ? "Ekspedisi" : "Tujuan";
        if (has(r, "alamat")) { s.alamat = String(cell(r, "alamat")).trim(); s.alamatAuto = false; }
        if (has(r, "kota")) s.kota = String(cell(r, "kota")).trim();
        // Koordinat: kolom lat/long Excel dipakai bila nilainya masuk akal; bila kosong/tidak wajar
        // (Excel berlocale Indonesia bisa membuang titik desimal: -5.1019978 -> -51019978) atau jauh (>~5 km)
        // dari titik di link, koordinat diambil dari link titik maps. Tidak terbaca sama sekali -> nilai lama tetap.
        let lat = has(r, "lat") ? parseNum(cell(r, "lat"), true) : NaN, lng = has(r, "lng") ? parseNum(cell(r, "lng"), true) : NaN;
        if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) { if (has(r, "lat") || has(r, "lng")) badKoord++; lat = NaN; lng = NaN; }
        const oldLat = s.lat, oldLng = s.lng;
        if (has(r, "link")) { const link = String(cell(r, "link")).trim(); s.link = link; const p = parseKoordinat(link); if (p && p.lat != null && (isNaN(lat) || Math.abs(lat - p.lat) > 0.05 || Math.abs(lng - p.lng) > 0.05)) { lat = p.lat; lng = p.lng; } }
        if (!isNaN(lat) && !isNaN(lng)) { s.lat = lat; s.lng = lng; }
        else if (s.lat == null) { const p = parseKoordinat(s.link); if (p && p.lat != null) { s.lat = p.lat; s.lng = p.lng; } }
        if (s.lat == null) tanpaKoord.push(s.nama);
        const moved = s.lat != null && (oldLat !== s.lat || oldLng !== s.lng);
        if (moved && !has(r, "alamat")) { s.alamatAuto = true; if (!has(r, "kota")) s.kota = ""; }
        if (s.lat != null && (moved || !s.alamat || !s.kota)) geo.push(s);
        if (has(r, "buka")) s.buka = normT(cell(r, "buka")) || s.buka;
        if (has(r, "tutup")) s.tutup = normT(cell(r, "tutup")) || s.tutup;
        if (has(r, "kg")) s.beratKg = parseNum(cell(r, "kg")) || 0;
        if (has(r, "frek")) s.frek = parseFrek(cell(r, "frek"));
        else if (baru) s.frek = s.antaran === "Origin" ? 0 : 1;
        if (has(r, "mgg")) { const v = parseInt(cell(r, "mgg")); if (v >= 1 && v <= 5) s.mingguKe = v; else delete s.mingguKe; }
        if (has(r, "akses")) { const J = jenisKendaraan(), A = aksesList(cell(r, "akses")).map(a => J.find(j => normJenis(j) === normJenis(a)) || a); if (A.length) s.akses = A; else delete s.akses; }
        if (has(r, "prio")) { const t = String(cell(r, "prio")).trim().toLowerCase(); if (/^(t|high|1)/.test(t)) s.prioritas = "Tinggi"; else if (/^(r|low|3)/.test(t)) s.prioritas = "Rendah"; else delete s.prioritas; }
        if (has(r, "loading")) s.loading = /naik|muat|pick/i.test(cell(r, "loading")) ? "Menaikkan" : "Menurunkan";
        if (has(r, "hari")) { const t = String(cell(r, "hari")).trim(); s.hariOperasi = /setiap|semua|tiap/i.test(t) ? [0, 1, 2, 3, 4, 5, 6] : [...new Set(t.split(/[,;/ ]+/).map(x => HARI3.findIndex(h => x.toLowerCase().startsWith(h.toLowerCase()))).filter(i => i >= 0))].sort((a, b) => a - b); }
      }
      if (!touched.size) throw new Error("tidak ada baris store");
      const tetap = state.stores.length - touched.size;
      save(); storeFilter = ""; setTab("store");
      const msg = `Upload "${file.name}": ${upd} store diperbarui, ${add} ditambah, ${tetap} tetap.` + (badKoord ? ` ${badKoord} baris lat/long tidak wajar diabaikan (koordinat diambil dari link).` : "") + (tanpaKoord.length ? ` ${tanpaKoord.length} store belum punya koordinat (cek link titik maps): ${tanpaKoord.slice(0, 5).join(", ")}${tanpaKoord.length > 5 ? ", …" : ""}.` : "");
      lastImport = msg; renderStore(); toast(msg, 5000);
      isiAlamatBanyak([...new Set(geo)]);
    } catch (e) { toast("Upload gagal: " + e.message, 4000); }
  };
  rd.readAsArrayBuffer(file);
}
let lastImport = "";
async function isiAlamatBanyak(list) {
  const b = document.getElementById("geoAll"); let n = 0, ok = 0;
  for (const s of list) {
    const i = state.stores.indexOf(s); if (i < 0) continue;
    n++; const bb = document.getElementById("geoAll"); if (bb) { bb.disabled = true; bb.textContent = "Mengisi alamat " + n + "/" + list.length + "…"; }
    if (await isiAlamat(s, i)) ok++;
  }
  const bb = document.getElementById("geoAll"); if (bb) { bb.disabled = false; bb.textContent = "⟳ Isi alamat otomatis"; }
  if (list.length) toast(ok + " dari " + list.length + " alamat terisi");
  return ok;
}
function askConfirm(text, actions) {
  const box = $("#confirmBox"); box.hidden = false;
  box.innerHTML = `<div class="banner info confirm" style="margin-bottom:16px"><span>${text}</span>${actions.map((a, i) => `<button class="btn sm ${i === 0 ? "primary" : ""}" type="button" data-ci="${i}">${esc(a[0])}</button>`).join("")}<button class="btn sm ghost" type="button" data-ci="x">Batal</button></div>`;
  box.querySelectorAll("[data-ci]").forEach(b => b.onclick = () => { box.hidden = true; box.innerHTML = ""; if (b.dataset.ci !== "x") actions[+b.dataset.ci][1](); });
  window.scrollTo({ top: 0 });
}

/* ---------- Menu ---------- */
$("#btnMenu").onclick = e => { e.stopPropagation(); $("#menuPop").hidden = !$("#menuPop").hidden; };
document.addEventListener("click", e => { if (!e.target.closest(".menu")) $("#menuPop").hidden = true; });
$("#menuPop").addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return; $("#menuPop").hidden = true;
  const a = b.dataset.act;
  if (a === "excel") exportExcel();
  if (a === "importStore") { if (typeof XLSX === "undefined") return toast("Library Excel gagal dimuat."); $("#fileStore").click(); }
  if (a === "template") storeTemplate();
  if (a === "unduhStore") storeDownload();
  if (a === "github") ghDialog();
  if (a === "muatbersama") muatBersama();
  if (a === "clear") askConfirm("Kosongkan semua kendaraan dan store? Parameter dan jam istirahat tetap.", [["Ya, kosongkan", () => { stopDeep(); state.vehicles = []; state.stores = []; save(); plan = null; planWeeks = null; mapDrawn = null; renderTab(); }]]);
});
$("#fileStore").onchange = e => { const f = e.target.files[0]; if (f) importStores(f); e.target.value = ""; };

/* ---------- mulai ---------- */
(function start() {
  let t = location.hash.slice(1);
  if (!document.getElementById("p-" + t)) { try { t = localStorage.getItem(LS_KEY + "-tab") || "plan"; } catch (e) { t = "plan"; } }
  if (!document.getElementById("p-" + t)) t = "plan";
  try { mergeJarak(JSON.parse(localStorage.getItem(JARAK_LS) || "null")); } catch (e) {}
  loadSavedPlan(); // plan terakhir yang disimpan langsung tampil; plan baru hanya dibuat saat tombol "Buat Plan" diklik
  setTab(t);
  loadShared().then(() => lengkapiAlamat());
})();
window.addEventListener("resize", () => { clearTimeout(ganttRs); ganttRs = setTimeout(() => { const w = $("#p-gantt").clientWidth; if (tab === "gantt" && plan && Math.abs(w - ganttW) > 40) renderGantt(); }, 200); });

/* Penjelasan di balik ikon "?" (Gandi 2026-11-27): teks .help disembunyikan, muncul saat kursor di atas "?" (atau diketuk di HP) */
const qBox = document.createElement("div"); qBox.id = "qtipBox"; qBox.className = "qtipbox"; qBox.setAttribute("role", "tooltip"); qBox.hidden = true; document.body.appendChild(qBox);
let qPinned = null;
function helpify(root) {
  root.querySelectorAll(".help:not([data-hp])").forEach(el => {
    el.dataset.hp = "1";
    if (!el.textContent.trim()) return;
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "qhelp"; btn.textContent = "?"; btn.setAttribute("aria-label", "Penjelasan"); btn.setAttribute("aria-describedby", "qtipBox");
    btn._srcs = [el];
    let host = null;
    const head = el.closest(".head"); if (head) host = head.querySelector("h2, h3");
    if (!host) { const f = el.closest(".field"); if (f && !f.querySelector(".gategrid")) host = f.querySelector("label"); }
    if (!host) for (let a = el.parentElement, k = 0; a && k < 4 && !host; a = a.parentElement, k++) host = a.querySelector(":scope > h3, :scope > .head h3, :scope > div > h3");
    if (!host) { const c = el.closest(".card"); if (c) host = c.querySelector("b"); }
    if (host && !host.contains(el)) { const ex = host.querySelector(":scope > .qhelp"); if (ex) ex._srcs.push(el); else host.appendChild(btn); el.style.display = "none"; }
    else { el.style.display = "none"; el.insertAdjacentElement("beforebegin", btn); }
  });
}
function qShow(btn) {
  qBox.innerHTML = (btn._srcs || []).filter(x => x.isConnected).map(x => { if (x.tagName === "DETAILS") { const c = x.cloneNode(true), sm = c.querySelector("summary"); const t = sm ? "<b>" + sm.innerHTML + "</b><br>" : ""; if (sm) sm.remove(); return "<div>" + t + c.innerHTML + "</div>"; } return "<div>" + x.innerHTML + "</div>"; }).join('<div style="height:8px"></div>'); qBox.hidden = false;
  const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
  qBox.style.left = "0px"; qBox.style.top = "0px";
  const w = qBox.offsetWidth, h = qBox.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8), y = r.bottom + 8;
  if (y + h > vh - 8 && r.top - h - 8 > 8) y = r.top - h - 8;
  qBox.style.left = Math.round(x) + "px"; qBox.style.top = Math.round(Math.max(8, y)) + "px";
}
function qHide() { qBox.hidden = true; qPinned = null; }
document.addEventListener("mouseover", e => { const b = e.target.closest && e.target.closest(".qhelp"); if (b && !qPinned) qShow(b); });
document.addEventListener("mouseout", e => { const b = e.target.closest && e.target.closest(".qhelp"); if (b && !qPinned && !(e.relatedTarget && b.contains(e.relatedTarget))) qBox.hidden = true; });
document.addEventListener("focusin", e => { if (e.target.classList && e.target.classList.contains("qhelp")) qShow(e.target); });
document.addEventListener("focusout", e => { if (e.target.classList && e.target.classList.contains("qhelp") && !qPinned) qBox.hidden = true; });
document.addEventListener("click", e => {
  const b = e.target.closest(".qhelp");
  if (b) { e.preventDefault(); e.stopPropagation(); if (qPinned === b) qHide(); else { qPinned = b; qShow(b); } return; }
  if (qPinned && !qBox.contains(e.target)) qHide();
}, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !qBox.hidden) qHide(); });
window.addEventListener("scroll", () => { if (!qBox.hidden) qHide(); }, true);
let qRaf = 0; new MutationObserver(() => { if (!qRaf) qRaf = requestAnimationFrame(() => { qRaf = 0; helpify(document.body); }); }).observe(document.body, { childList: true, subtree: true });
helpify(document.body);
