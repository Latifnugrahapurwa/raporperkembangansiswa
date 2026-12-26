// Sinkronisasi rapor antar guru (dipakai index.html)
let siap = false;
let dasar = {};            // versi terakhir yang diketahui dari server, per baris
let antrean = Promise.resolve();
let timerSimpan = null;
const SEMUA_TW = ['I', 'II', 'III', 'IV'];
const TIDAK_DIBAGI = ['geminiApiKey', 'driveScriptUrl'];

const salin = o => JSON.parse(JSON.stringify(o));
const stabil = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
const sama = (a, b) => stabil(a) === stabil(b);
const kunci = r => r.id + '|' + r.triwulan;
const kotor = (l, b) => !b || l.urutan !== b.urutan || !sama(l.data, b.data);

function setStatusSinkron(msg, galat = false) {
  const el = document.getElementById('driveStatus');
  if (el) { el.textContent = msg; el.title = msg; el.style.color = galat ? '#dc2626' : '#0f766e'; }
  ['navSyncDot', 'sidebarSyncDot'].forEach(id => {
    const d = document.getElementById(id);
    if (!d) return;
    d.classList.toggle('error', galat);
    d.title = msg;
  });
}

// Beri ID tetap pada tiap siswa (sama di semua triwulan)
function siapkanId() {
  const daftar = [appState.students, ...SEMUA_TW.map(t => appState.triwulanData?.[t])].filter(Array.isArray);
  const ciri = s => (s.nis || s.name || '').trim();
  const peta = new Map();
  Object.values(dasar).forEach(r => { if (r.id !== 'config' && ciri(r.data)) peta.set(ciri(r.data), r.id); });
  daftar.forEach(d => d.forEach(s => { if (s.id && ciri(s)) peta.set(ciri(s), s.id); }));
  daftar.forEach(d => {
    const dipakai = new Set(d.map(s => s.id).filter(Boolean));
    d.forEach(s => {
      if (s.id) return;
      const lama = peta.get(ciri(s));
      s.id = lama && !dipakai.has(lama) ? lama : crypto.randomUUID();
      dipakai.add(s.id);
      if (ciri(s)) peta.set(ciri(s), s.id);
    });
  });
}

function barisLokal() {
  siapkanId();
  syncCurrentToTriwulanStore();
  const hasil = {};
  const cfg = salin(appState.config);
  TIDAK_DIBAGI.forEach(k => delete cfg[k]);
  if (cfg.title) cfg.title = cfg.title.replace(/TRIWULAN (IV|I{1,3})\b/, 'TRIWULAN {TW}');
  hasil['config|-'] = { id: 'config', triwulan: '-', urutan: 0, data: cfg };
  SEMUA_TW.forEach(tw => (appState.triwulanData[tw] || []).forEach((s, i) => {
    const data = salin(s);
    delete data.id;
    hasil[s.id + '|' + tw] = { id: s.id, triwulan: tw, urutan: i, data };
  }));
  return hasil;
}

// Gabung 3 arah: kolom yang saya ubah dipakai, sisanya ikut server
function gabungData(b = {}, l, s) {
  const hasil = {};
  new Set([...Object.keys(l), ...Object.keys(s)]).forEach(k => {
    if (k === 'scores' && l[k] && s[k]) hasil[k] = gabungData(b[k], l[k], s[k]);
    else {
      const v = sama(l[k], b[k]) ? s[k] : l[k];
      if (v !== undefined) hasil[k] = v;
    }
  });
  return hasil;
}

function terapkan(peta) {
  const idAktif = appState.students[appState.activeIndex]?.id;
  const tw = appState.activeTriwulan;
  const cfg = peta['config|-'];
  if (cfg) {
    Object.assign(appState.config, salin(cfg.data));
    if (appState.config.title) appState.config.title = appState.config.title.replace('{TW}', tw);
  }
  const baru = {};
  SEMUA_TW.forEach(t => {
    const d = Object.values(peta).filter(r => r.triwulan === t)
      .sort((a, b) => a.urutan - b.urutan || a.id.localeCompare(b.id))
      .map(r => ({ id: r.id, ...salin(r.data) }));
    baru[t] = d.length ? d : null;
  });
  appState.triwulanData = baru;
  let aktif = baru[tw];
  if (!aktif) {
    const sumber = SEMUA_TW.map(t => baru[t]).find(Boolean);
    aktif = sumber ? sumber.map(s => ({ id: s.id, name: s.name, nis: s.nis, classOverride: s.classOverride, scores: createDefaultScores(), refleksi: '', saran: '' }))
      : appState.students;
  }
  appState.students = salin(aktif);
  appState.activeIndex = Math.max(0, appState.students.findIndex(s => s.id === idAktif));
  ensureTriwulanStructure();
}

const sedangMengetik = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' && !['checkbox', 'file'].includes(a.type) || a.tagName === 'TEXTAREA' || a.isContentEditable);
};

async function tarik(pertama = false) {
  const { data, error } = await sb.from('rapor').select('id,triwulan,urutan,data,versi');
  if (error) throw error;
  const lokal = pertama ? {} : barisLokal();
  const server = Object.fromEntries(data.map(r => [kunci(r), r]));
  const hasil = {};
  data.forEach(s => {
    const k = kunci(s), l = lokal[k], b = dasar[k];
    if (b && !l) return;                       // saya hapus, belum terkirim
    hasil[k] = l && b ? { ...s, urutan: l.urutan === b.urutan ? s.urutan : l.urutan, data: gabungData(b.data, l.data, s.data) } : s;
    dasar[k] = s;
  });
  Object.entries(lokal).forEach(([k, l]) => {
    if (server[k]) return;
    if (dasar[k]) delete dasar[k];             // dihapus guru lain
    else hasil[k] = l;                         // baris baru saya
  });
  if (data.length) {
    terapkan(hasil);
    if (pertama || !sedangMengetik()) renderAll();
  }
  return data.length;
}

async function dorong(ulang = 0) {
  const lokal = barisLokal();
  let bentrok = false;
  for (const [k, l] of Object.entries(lokal)) {
    const b = dasar[k];
    if (!kotor(l, b)) continue;
    const { error, data } = b
      ? await sb.from('rapor').update({ urutan: l.urutan, data: l.data, versi: b.versi + 1 })
          .eq('id', l.id).eq('triwulan', l.triwulan).eq('versi', b.versi).select('versi')
      : await sb.from('rapor').insert({ ...l, versi: 1 }).select('versi');
    if (error && error.code !== '23505') throw error;
    if (error || !data.length) { bentrok = true; continue; }
    dasar[k] = { ...l, versi: data[0].versi };
  }
  for (const [k, b] of Object.entries(dasar)) {
    if (lokal[k]) continue;
    const { error, data } = await sb.from('rapor').delete()
      .eq('id', b.id).eq('triwulan', b.triwulan).eq('versi', b.versi).select('id');
    if (error) throw error;
    if (data.length) delete dasar[k]; else bentrok = true;
  }
  if (bentrok) {
    if (ulang >= 3) throw new Error('Data sedang diubah guru lain, coba simpan lagi.');
    await tarik();
    await dorong(ulang + 1);
  }
}

// Semua operasi server dijalankan bergiliran
function jalankan(tugas, pesanSukses) {
  antrean = antrean.then(async () => {
    try {
      await tugas();
      if (pesanSukses) setStatusSinkron(`${pesanSukses} (${new Date().toLocaleTimeString('id-ID')})`);
    } catch (e) {
      console.error(e);
      setStatusSinkron('Gagal sinkron: ' + e.message, true);
    }
  });
  return antrean;
}

const simpanSekarang = () => { clearTimeout(timerSimpan); timerSimpan = null; return jalankan(() => dorong(), 'Tersimpan'); };
const muatUlang = () => jalankan(async () => { await dorong(); await tarik(); }, 'Data terbaru dimuat');

function saveState() {
  if (!siap) return;
  syncCurrentToTriwulanStore();
  localStorage.setItem('gemini_key', appState.config.geminiApiKey || '');
  setStatusSinkron('Menyimpan...');
  clearTimeout(timerSimpan);
  timerSimpan = setTimeout(simpanSekarang, 1200);
}

const belumTersimpan = () => {
  const l = barisLokal();
  return Object.keys(dasar).length > 0 && (Object.entries(l).some(([k, r]) => kotor(r, dasar[k])) || Object.keys(dasar).some(k => !l[k]));
};
window.addEventListener('beforeunload', e => { if (siap && (timerSimpan || belumTersimpan())) e.preventDefault(); });

async function bukaPortalOrtu() {
  const jendela = window.open('', '_blank');
  try {
    await simpanSekarang();
    if (belumTersimpan() || !Object.keys(dasar).length) await dorong();
    const token = await buatLinkOrtu(appState.students[appState.activeIndex].id);
    const link = new URL('portal_orang_tua.html?t=' + token, location.href).href;
    navigator.clipboard?.writeText(link).catch(() => {});
    if (jendela) jendela.location = link;
    setStatusSinkron('Link orang tua disalin');
  } catch (e) {
    jendela?.close();
    alert('Gagal membuat link: ' + e.message);
  }
}

async function mulaiAplikasi() {
  localStorage.removeItem('rapor_triwulan_kk1_v3');   // bersihkan data siswa versi lama di browser
  appState.students = createInitialStudents(21);
  ensureTriwulanStructure();
  restoreSidebarTab();
  renderAll();
  await masukGuru();
  appState.config.geminiApiKey = localStorage.getItem('gemini_key') || '';
  let jumlah;
  try { jumlah = await tarik(true); }
  catch (e) { alert('Gagal memuat data: ' + e.message + '\nMuat ulang halaman untuk mencoba lagi.'); return; }
  siap = true;
  if (!jumlah) renderAll();
  setStatusSinkron(jumlah ? 'Tersinkron' : 'Database masih kosong. Pulihkan backup JSON atau langsung isi data.');
  setInterval(() => {
    if (document.hidden || timerSimpan || sedangMengetik()) return;
    jalankan(async () => { await dorong(); await tarik(); });
  }, 10000);
}
