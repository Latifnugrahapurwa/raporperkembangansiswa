-- Jalankan seluruh isi file ini di Supabase > SQL Editor. Aman dijalankan ulang.
create table if not exists public.guru (
  email text primary key check (email = lower(email)),
  nama  text
);
-- Satu baris = satu siswa pada satu triwulan (baris 'config' = pengaturan rapor)
create table if not exists public.rapor (
  id text not null,
  triwulan text not null,
  urutan int not null default 0,
  data jsonb not null,
  versi int not null default 1,
  diubah_oleh text,
  diubah_pada timestamptz not null default now(),
  primary key (id, triwulan)
);
create table if not exists public.link_ortu (
  siswa_id text primary key,
  token uuid not null unique default gen_random_uuid()
);
create table if not exists public.rapor_riwayat (
  no bigint generated always as identity primary key,
  id text, triwulan text, data jsonb, diubah_oleh text,
  dicatat_pada timestamptz not null default now()
);

create or replace function public.is_guru() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guru where email = lower(auth.jwt() ->> 'email'))
$$;

-- Catat pengubah, dan simpan cadangan versi lama (maks. 1 per 10 menit, selalu saat dihapus)
create or replace function public.catat_rapor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and not exists (
       select 1 from rapor_riwayat r where r.id = old.id and r.triwulan = old.triwulan
       and r.dicatat_pada > now() - interval '10 minutes')) then
    insert into rapor_riwayat(id, triwulan, data, diubah_oleh)
    values (old.id, old.triwulan, old.data, old.diubah_oleh);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.diubah_oleh := coalesce(auth.jwt() ->> 'email', 'orang tua');
  new.diubah_pada := now();
  return new;
end $$;
drop trigger if exists trg_rapor on public.rapor;
create trigger trg_rapor before insert or update or delete on public.rapor
  for each row execute function public.catat_rapor();

alter table public.guru enable row level security;
alter table public.rapor enable row level security;
alter table public.link_ortu enable row level security;
alter table public.rapor_riwayat enable row level security;
drop policy if exists guru_rapor on public.rapor;
create policy guru_rapor on public.rapor for all to authenticated using (is_guru()) with check (is_guru());
drop policy if exists guru_link on public.link_ortu;
create policy guru_link on public.link_ortu for all to authenticated using (is_guru()) with check (is_guru());
drop policy if exists guru_riwayat on public.rapor_riwayat;
create policy guru_riwayat on public.rapor_riwayat for select to authenticated using (is_guru());

-- Isian presentasi oleh guru
create or replace function public.simpan_input_guru(p_id text, p_tw text, p_input jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update rapor set data = jsonb_set(data, '{input}', coalesce(data -> 'input', '{}') || p_input),
                   versi = versi + 1
  where id = p_id and triwulan = p_tw;
  if not found then raise exception 'Data siswa belum tersimpan'; end if;
end $$;

-- Orang tua: hanya data anaknya sendiri, lewat token rahasia
create or replace function public.data_ortu(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'config', (select jsonb_build_object('school', data->'school', 'year', data->'year',
                 'className', data->'className', 'teacher', data->'teacher')
               from rapor where id = 'config'),
    'rapor', jsonb_agg(jsonb_build_object('triwulan', r.triwulan, 'data', r.data) order by r.triwulan))
  from link_ortu l join rapor r on r.id = l.siswa_id
  where l.token = p_token
  having count(*) > 0
$$;

create or replace function public.simpan_ortu(p_token uuid, p_tw text, p_input jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare bersih jsonb;
begin
  if pg_column_size(p_input) > 20000 then raise exception 'Isian terlalu panjang'; end if;
  select coalesce(jsonb_object_agg(key, value), '{}') into bersih
    from jsonb_each(p_input) where key in ('murid', 'ortu');
  update rapor r set data = jsonb_set(r.data, '{input}', coalesce(r.data -> 'input', '{}') || bersih),
                     versi = r.versi + 1
  from link_ortu l where l.token = p_token and r.id = l.siswa_id and r.triwulan = p_tw;
  if not found then raise exception 'Link tidak valid'; end if;
end $$;

revoke execute on function public.data_ortu(uuid), public.simpan_ortu(uuid, text, jsonb),
  public.simpan_input_guru(text, text, jsonb) from public;
grant execute on function public.data_ortu(uuid), public.simpan_ortu(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.simpan_input_guru(text, text, jsonb) to authenticated;

-- DAFTARKAN GURU: ganti emailnya, hapus tanda "--", lalu jalankan.
-- insert into public.guru (email, nama) values ('guru1@sekolah.sch.id', 'Guru Satu'), ('guru2@sekolah.sch.id', 'Guru Dua');
