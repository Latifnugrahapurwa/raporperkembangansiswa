// Penanda guru yang sedang online / mengedit (dipakai index.html)
(() => {
  let lain = [], terakhirEdit = 0, posisi = '', sibuk = false, waktuKirim = 0, gagal = false;

  const gaya = document.createElement('style');
  gaya.textContent = `
    #barHadir{flex:none;margin:8px 8px 0;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:12px;padding:10px 12px;font:12px/1.5 system-ui,sans-serif;}
    #barHadir .bentrok{margin-top:6px;padding:6px 8px;border-radius:8px;background:#fef3c7;color:#92400e;font-weight:600}
    .tanda-guru{display:block;margin-top:2px;font-size:10px;font-weight:700;color:#b45309}
    @media print{#barHadir,.tanda-guru{display:none!important}}`;
  document.head.append(gaya);
  const bar = document.createElement('div');
  bar.id = 'barHadir';
  bar.hidden = true;
  const panel = document.getElementById('studentList').closest('aside, .sidebar');
  if (panel) panel.prepend(bar); else document.body.append(bar);

  const siswaAktif = () => appState.students[appState.activeIndex];
  const sedangEdit = () => Date.now() - terakhirEdit < 15000;

  function baris(teks, kelas) {
    const d = document.createElement('div');
    d.textContent = teks;
    if (kelas) d.className = kelas;
    bar.append(d);
  }

  function gambar() {
    bar.hidden = false;
    bar.replaceChildren();
    if (gagal) return baris('⚠️ Penanda guru online tidak tersambung');
    if (!lain.length) baris('🟢 Hanya Anda yang sedang online');
    lain.forEach(g => {
      const semua = appState.triwulanData?.[g.triwulan] || [];
      const s = semua.find(x => x.id === g.siswa_id) || appState.students.find(x => x.id === g.siswa_id);
      baris(`${g.mengedit ? '✏️' : '🟢'} ${g.nama} ${g.mengedit ? 'sedang mengedit' : 'melihat'} ${s ? s.name : 'data rapor'} (TW ${g.triwulan})`);
    });
    const sama = lain.filter(g => g.siswa_id === siswaAktif()?.id && g.triwulan === appState.activeTriwulan);
    if (sama.length) baris(`${sama.map(g => g.nama).join(', ')} juga membuka siswa ini. Koordinasikan dulu sebelum mengubah.`, 'bentrok');
    tandaiDaftar();
  }

  function tandaiDaftar() {
    document.querySelectorAll('#studentList .student-item').forEach(el => {
      const teks = lain.filter(g => g.siswa_id === el.dataset.id && g.triwulan === appState.activeTriwulan)
        .map(g => (g.mengedit ? '✏️ ' : '👁 ') + g.nama).join(', ');
      let t = el.querySelector('.tanda-guru');
      if (!teks) return t?.remove();
      if (!t) {
        t = document.createElement('span');
        t.className = 'tanda-guru';
        el.querySelector('.student-info').append(t);
      }
      if (t.textContent !== teks) t.textContent = teks;
    });
  }

  async function lapor() {
    if (!siap || sibuk || document.hidden) return;
    sibuk = true;
    const id = siswaAktif()?.id || null, tw = appState.activeTriwulan, edit = sedangEdit();
    posisi = [id, tw, edit].join();
    waktuKirim = Date.now();
    const { data, error } = await sb.rpc('hadir', { p_siswa: id, p_tw: tw, p_edit: edit });
    sibuk = false;
    gagal = !!error;
    if (error) console.error(error); else lain = data;
    gambar();
  }

  // Ketikan, pilihan, atau klik pada lembar rapor dihitung sebagai "mengedit"
  const catat = e => {
    if (e.target.closest('#studentList, .toolbar, #studentSearchInput')) return;
    terakhirEdit = Date.now();
  };
  document.addEventListener('input', catat, true);
  document.addEventListener('click', e => { if (e.target.closest('table')) catat(e); }, true);

  const daftar = document.getElementById('studentList');
  new MutationObserver(tandaiDaftar).observe(daftar, { childList: true });

  // Cek tiap detik; kirim segera bila berpindah siswa, selain itu tiap 5 detik
  setInterval(() => {
    if (!siap) return;
    const kini = [siswaAktif()?.id || null, appState.activeTriwulan, sedangEdit()].join();
    if (kini !== posisi || Date.now() - waktuKirim > 5000) lapor();
  }, 1000);
})();
