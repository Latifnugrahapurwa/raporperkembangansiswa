// Koneksi Supabase + layar login guru
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function masukGuru() {
  return new Promise(resolve => {
    const layar = document.createElement('div');
    layar.id = 'layarLogin';
    layar.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f172a;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif';
    layar.innerHTML = `
      <form style="background:#fff;color:#0f172a;padding:24px;border-radius:14px;width:min(320px,90vw);display:grid;gap:10px">
        <strong style="font-size:18px">Login Guru</strong>
        <input name="email" type="email" placeholder="Email" required autocomplete="username" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px">
        <input name="sandi" type="password" placeholder="Kata sandi" required autocomplete="current-password" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px">
        <button style="padding:10px;border:0;border-radius:8px;background:#1d4ed8;color:#fff;font-weight:600;cursor:pointer">Masuk</button>
        <small data-pesan style="color:#dc2626"></small>
      </form>`;
    document.body.appendChild(layar);
    const form = layar.querySelector('form');
    const pesan = layar.querySelector('[data-pesan]');

    async function periksa() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return;
      const { data: boleh, error } = await sb.rpc('is_guru');
      if (error || !boleh) {
        pesan.textContent = error ? error.message : 'Akun ini belum terdaftar sebagai guru.';
        await sb.auth.signOut();
        return;
      }
      layar.remove();
      tombolKeluar(session.user.email);
      resolve(session);
    }
    form.onsubmit = async e => {
      e.preventDefault();
      pesan.textContent = 'Memeriksa...';
      const { error } = await sb.auth.signInWithPassword({ email: form.email.value.trim(), password: form.sandi.value });
      if (error) { pesan.textContent = 'Login gagal: ' + error.message; return; }
      await periksa();
    };
    periksa();
  });
}

function tombolKeluar(email) {
  const b = document.createElement('button');
  b.className = 'no-print';
  b.textContent = 'Keluar (' + email + ')';
  b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9999;padding:8px 12px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer;font-size:12px';
  b.onclick = async () => { await sb.auth.signOut(); location.reload(); };
  const s = document.createElement('style');
  s.textContent = '@media print{.no-print{display:none!important}}';
  document.head.append(s);
  document.body.appendChild(b);
}

async function buatLinkOrtu(siswaId) {
  let r = await sb.from('link_ortu').upsert({ siswa_id: siswaId }, { onConflict: 'siswa_id', ignoreDuplicates: true });
  if (r.error) throw r.error;
  r = await sb.from('link_ortu').select('token').eq('siswa_id', siswaId).single();
  if (r.error) throw r.error;
  return r.data.token;
}
