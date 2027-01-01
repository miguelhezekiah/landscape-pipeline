-- Database update for the phone site: edits, exact spots, more photos, new plants, workers, work without a finding, the team
-- code sign-in and planting status.
--
-- Supabase > SQL Editor > New query > paste all of this > Run. It can be run again without harm.
-- It only adds. No record is changed or deleted.
begin;
set local search_path = public, extensions;

alter table masalah add column if not exists spesies text; -- the plant to add

create table if not exists spesies_tambahan (
  id text primary key,
  data jsonb not null,
  kode_staf text,
  dibuat timestamptz not null default now()
);
alter table spesies_tambahan enable row level security;
revoke all on spesies_tambahan from anon, authenticated;
grant all on spesies_tambahan to service_role;

-- A finding is a list of records with the same masalah_id: found, changed (id starts with ME-), closed.
-- The newest change decides what it says. A change never opens a closed finding again.
create or replace view masalah_rinci as
with awal as (select distinct on (masalah_id) * from masalah where id not like 'ME-%' order by masalah_id, waktu, id),
ubah as (select distinct on (masalah_id) * from masalah where id like 'ME-%' order by masalah_id, waktu desc, id desc),
akhir as (select distinct on (masalah_id) masalah_id, status, waktu from masalah where id not like 'ME-%' order by masalah_id, waktu desc, id desc),
utama as (select distinct on (masalah_id) masalah_id, prioritas from masalah where nullif(prioritas, '') is not null order by masalah_id, waktu desc, id desc)
select a.masalah_id, a.waktu as dibuka, a.kode_staf as oleh,
  case when u.id is null then a.kode_tanaman else u.kode_tanaman end as kode_tanaman,
  case when u.id is null then a.kode_bedeng else u.kode_bedeng end as kode_bedeng,
  case when u.id is null then a.zona else u.zona end as zona,
  case when u.id is null then a.jenis_masalah else u.jenis_masalah end as jenis_masalah,
  coalesce(p.prioritas, a.prioritas) as prioritas, k.status,
  case when u.id is null then a.catatan else u.catatan end as catatan, greatest(k.waktu, u.waktu) as update_terakhir,
  case when u.id is null then a.foto_ids else u.foto_ids end as foto_ids,
  case when u.id is null then a.lat else u.lat end as lat, case when u.id is null then a.lon else u.lon end as lon,
  case when u.id is null then a.geom else u.geom end as geom,
  case when u.id is null then a.spesies else u.spesies end as spesies, k.waktu as ditutup
from awal a join akhir k using (masalah_id) left join ubah u using (masalah_id) left join utama p using (masalah_id);
alter view masalah_rinci set (security_invoker = on);
revoke all on masalah_rinci from anon, authenticated;
grant select on masalah_rinci to service_role;

create or replace view masalah_terbuka as
select masalah_id, dibuka, oleh, kode_tanaman, kode_bedeng, zona, jenis_masalah, prioritas, status, catatan, update_terakhir, foto_ids, lat, lon,
  geom::geometry(Point, 4326) as geom, spesies
from masalah_rinci where status not in ('Selesai', 'Ditutup');
alter view masalah_terbuka set (security_invoker = on);

create or replace function _masalah_json(m masalah_rinci) returns jsonb language sql stable set search_path = public, extensions as $$
  select jsonb_build_object('masalah_id', m.masalah_id, 'dibuka', m.dibuka, 'oleh', _nama_staf(m.oleh), 'kode_tanaman', m.kode_tanaman,
    'kode_bedeng', m.kode_bedeng, 'zona', m.zona, 'jenis_masalah', m.jenis_masalah, 'prioritas', m.prioritas, 'status', m.status,
    'catatan', m.catatan, 'update_terakhir', m.update_terakhir, 'lat', m.lat, 'lon', m.lon, 'spesies', m.spesies, 'foto_ids', m.foto_ids,
    'foto', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'link', f.link) order by p.n)
      from unnest(string_to_array(replace(coalesce(m.foto_ids, ''), ' ', ''), ',')) with ordinality p(id, n)
      join foto f on f.id = p.id where f.link is not null), '[]'::jsonb))
$$;

create or replace function _masalah_list() returns jsonb language sql stable set search_path = public, extensions as $$
  select coalesce(jsonb_agg(_masalah_json(m) order by case m.prioritas when 'Tinggi' then 3 when 'Sedang' then 2 when 'Rendah' then 1 else 0 end desc,
    m.dibuka), '[]'::jsonb) from masalah_rinci m where m.status not in ('Selesai', 'Ditutup')
$$;

-- Work as it reads after corrections. A correction points at the first record, and the last one received wins.
create or replace view aktivitas_rinci as
select distinct on (coalesce(nullif(koreksi_dari, ''), id)) coalesce(nullif(koreksi_dari, ''), id) as asal, a.*
from aktivitas a order by coalesce(nullif(koreksi_dari, ''), id), diterima desc, id desc;
alter view aktivitas_rinci set (security_invoker = on);
revoke all on aktivitas_rinci from anon, authenticated;
grant select on aktivitas_rinci to service_role;

create or replace function _kerja_json(a aktivitas_rinci) returns jsonb language sql stable set search_path = public, extensions as $$
  select jsonb_build_object('id', a.asal, 'waktu', a.waktu, 'kode_staf', a.kode_staf, 'oleh', _nama_staf(a.kode_staf), 'jenis_aktivitas', a.jenis_aktivitas,
    'kode_tanaman', a.kode_tanaman, 'kode_bedeng', a.kode_bedeng, 'zona', a.zona, 'jumlah', a.jumlah, 'satuan', a.satuan, 'produk', a.produk,
    'durasi_menit', a.durasi_menit, 'catatan', a.catatan, 'lat', a.lat, 'lon', a.lon, 'foto_ids', a.foto_ids,
    'foto', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'link', f.link) order by p.n)
      from unnest(string_to_array(replace(coalesce(a.foto_ids, ''), ' ', ''), ',')) with ordinality p(id, n)
      join foto f on f.id = p.id where f.link is not null), '[]'::jsonb))
$$;

-- findings closed in the last 14 days, with the work that closed them
create or replace function _selesai_list() returns jsonb language sql stable set search_path = public, extensions as $$
  select coalesce(jsonb_agg(_masalah_json(m) || jsonb_build_object('ditutup', m.ditutup, 'kerja',
    (select _kerja_json(a) from aktivitas_rinci a where a.asal = 'SL-' || m.masalah_id)) order by m.ditutup desc), '[]'::jsonb)
  from masalah_rinci m where m.status in ('Selesai', 'Ditutup') and m.ditutup > now() - interval '14 days'
$$;

-- who is on site today, and today's work. Workers see only themselves.
create or replace function _tim(u personel) returns jsonb language sql stable set search_path = public, extensions as $$
  with hari as (select kode_staf, min(waktu) filter (where lower(jenis) = 'masuk') as masuk,
      max(waktu) filter (where lower(jenis) in ('keluar', 'pulang')) as keluar,
      (array_agg(lower(jenis) order by waktu desc, diterima desc))[1] as akhir
    from absensi where (waktu at time zone 'Asia/Jakarta')::date = _hari_ini() group by 1)
  select jsonb_build_object('me', u.kode_staf, 'date', _hari_ini(),
    'workers', coalesce((select jsonb_agg(jsonb_build_object('k', p.kode_staf, 'n', p.nama, 'p', p.peran, 'login', coalesce(p.email, '') <> '',
        'in', h.masuk, 'out', case when h.akhir <> 'masuk' then h.keluar end) order by p.nama)
      from personel p left join hari h using (kode_staf)
      where p.aktif and p.peran <> 'bod' and (u.peran in ('admin', 'lead') or p.kode_staf = u.kode_staf)), '[]'::jsonb),
    'work', coalesce((select jsonb_agg(_kerja_json(a) order by a.waktu desc) from aktivitas_rinci a
      where (a.waktu at time zone 'Asia/Jakarta')::date = _hari_ini()
        and (u.peran in ('admin', 'lead') or a.kode_staf = u.kode_staf or a.produk like '%' || u.kode_staf || '%')), '[]'::jsonb))
$$;

create or replace function _spesies_list() returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(data || jsonb_build_object('id', id) order by dibuat), '[]'::jsonb) from spesies_tambahan
$$;

-- Planting status: every mark is kept, and the newest one of a bed counts. 'unset' clears it.
create table if not exists status_tanam (
  id text primary key,
  waktu timestamptz not null,
  diterima timestamptz not null default now(),
  kode_staf text,
  kode_bedeng text not null,
  status text not null check (status in ('planted', 'not_planted', 'unset')),
  prioritas text check (prioritas in ('Tinggi', 'Sedang', 'Rendah')),
  check ((status = 'not_planted') = (prioritas is not null))
);
create index if not exists status_tanam_bedeng on status_tanam (kode_bedeng, waktu desc, diterima desc);
alter table status_tanam enable row level security;
revoke all on status_tanam from anon, authenticated;
grant all on status_tanam to service_role;

create or replace function _tanam_list() returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(kode_bedeng, jsonb_build_object('s', status, 'p', prioritas)), '{}'::jsonb)
  from (select distinct on (kode_bedeng) * from status_tanam order by kode_bedeng, waktu desc, diterima desc, id desc) t where status <> 'unset'
$$;

-- the two functions below are the existing ones, with the additions
create or replace function _simpan(u personel, e jsonb) returns jsonb language plpgsql set search_path = public, extensions as $$
declare
  t text := e->>'type';
  d jsonb := coalesce(e->'data', '{}'::jsonb);
  i text := e->>'id';
  w timestamptz := _waktu(d->'waktu');
  n int;
  k text;
begin
  if i is null or i !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'bad_id'; end if;
  if t = 'aktivitas' then
    if _bersih(d->'jenis_aktivitas') is null then raise exception 'jenis_aktivitas wajib'; end if;
    insert into aktivitas (id, waktu, kode_staf, email, jenis_aktivitas, kode_tanaman, kode_bedeng, zona, jumlah, satuan, produk,
      durasi_menit, tugas_id, lat, lon, akurasi_m, foto_ids, catatan, koreksi_dari)
    values (i, w, u.kode_staf, u.email, _bersih(d->'jenis_aktivitas'), _bersih(d->'kode_tanaman'), _bersih(d->'kode_bedeng'), _bersih(d->'zona'),
      _angka(d->'jumlah'), _bersih(d->'satuan'), _bersih(d->'produk'), _angka(d->'durasi_menit'), _bersih(d->'tugas_id'),
      _angka(d->'lat'), _angka(d->'lon'), _angka(d->'akurasi_m'), _bersih(d->'foto_ids'), _bersih(d->'catatan'), _bersih(d->'koreksi_dari'))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
    if n > 0 and _bersih(d->'tugas_id') is not null then
      update tugas set status = 'Selesai', selesai_pada = w, selesai_oleh = u.kode_staf where id = _bersih(d->'tugas_id');
    end if;
  elsif t = 'inspeksi' then
    if _angka(d->'skor_kesehatan') is null or _angka(d->'skor_kesehatan') not between 0 and 5 then raise exception 'skor_kesehatan harus 0–5'; end if;
    insert into inspeksi (id, waktu, kode_staf, email, kode_tanaman, kode_bedeng, skor_kesehatan, gejala, tinggi_cm, dbh_cm, lebar_tajuk_cm,
      foto_ids, lat, lon, catatan, koreksi_dari)
    values (i, w, u.kode_staf, u.email, _bersih(d->'kode_tanaman'), _bersih(d->'kode_bedeng'), _angka(d->'skor_kesehatan')::int, _bersih(d->'gejala'),
      _angka(d->'tinggi_cm'), _angka(d->'dbh_cm'), _angka(d->'lebar_tajuk_cm'), _bersih(d->'foto_ids'), _angka(d->'lat'), _angka(d->'lon'),
      _bersih(d->'catatan'), _bersih(d->'koreksi_dari'))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
  elsif t = 'masalah' then
    insert into masalah (id, waktu, kode_staf, email, masalah_id, kode_tanaman, kode_bedeng, zona, jenis_masalah, prioritas, status,
      foto_ids, lat, lon, catatan, spesies)
    values (i, w, u.kode_staf, u.email, coalesce(_bersih(d->'masalah_id'), i), _bersih(d->'kode_tanaman'), _bersih(d->'kode_bedeng'),
      _bersih(d->'zona'), _bersih(d->'jenis_masalah'), _bersih(d->'prioritas'), coalesce(_bersih(d->'status'), 'Baru'),
      _bersih(d->'foto_ids'), _angka(d->'lat'), _angka(d->'lon'), _bersih(d->'catatan'), _bersih(d->'spesies'))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
  elsif t = 'foto' then
    if _bersih(d->'link') is null then raise exception 'foto tidak valid'; end if;
    insert into foto (id, waktu, kode_staf, kode_tanaman, kode_bedeng, jenis_foto, link, path)
    values (i, w, u.kode_staf, _bersih(d->'kode_tanaman'), _bersih(d->'kode_bedeng'), coalesce(_bersih(d->'jenis_foto'), 'standar'),
      _bersih(d->'link'), _bersih(d->'path'))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
  elsif t = 'absensi' then
    k := coalesce(_bersih(d->'kode_staf'), u.kode_staf);
    if k <> u.kode_staf and u.peran not in ('admin', 'lead') then raise exception 'forbidden'; end if;
    if not exists (select 1 from personel where kode_staf = k) then raise exception 'worker_not_found'; end if;
    insert into absensi (id, waktu, kode_staf, jenis, zona, lat, lon)
    values (i, w, k, _bersih(d->'jenis'), _bersih(d->'zona'), _angka(d->'lat'), _angka(d->'lon'))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
  elsif t = 'lokasi' then
    insert into lokasi (id, waktu, kode_staf, lat, lon, akurasi_m)
    values (i, w, u.kode_staf, _angka(d->'lat'), _angka(d->'lon'), _angka(d->'akurasi_m'))
    on conflict (id) do nothing;
    get diagnostics n = row_count;
  elsif t = 'pekerja' then -- a worker without a login, added by a lead or admin
    if u.peran not in ('admin', 'lead') then raise exception 'forbidden'; end if;
    if d ? 'hapus' then
      update personel set aktif = false where kode_staf = _bersih(d->'kode') and peran = 'kru' and coalesce(email, '') = '';
    else
      if _bersih(d->'nama') is null then raise exception 'name_missing'; end if;
      insert into personel (kode_staf, nama, peran) values (i, left(_bersih(d->'nama'), 80), 'kru') on conflict (kode_staf) do nothing;
    end if;
    get diagnostics n = row_count;
  elsif t = 'spesies' then -- a plant that wasn't in the list
    if u.peran = 'bod' then raise exception 'forbidden'; end if;
    if coalesce(_bersih(d->'plant'->'latin'), _bersih(d->'plant'->'local')) is null then raise exception 'name_missing'; end if;
    insert into spesies_tambahan (id, data, kode_staf) values (i, d->'plant', u.kode_staf) on conflict (id) do nothing;
    get diagnostics n = row_count;
  elsif t = 'tanam' then -- whether a bed is planted
    if u.peran = 'bod' then raise exception 'forbidden'; end if;
    insert into status_tanam (id, waktu, kode_staf, kode_bedeng, status, prioritas)
    values (i, w, u.kode_staf, _bersih(d->'kode_bedeng'), _bersih(d->'status'), _bersih(d->'prioritas')) on conflict (id) do nothing;
    get diagnostics n = row_count;
  else
    raise exception 'bad_type';
  end if;
  return case when n > 0 then jsonb_build_object('id', i, 'saved', true) else jsonb_build_object('id', i, 'duplicate', true) end;
end $$;

create or replace function api(p_email text, p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql set search_path = public, extensions set timezone = 'Asia/Jakarta' as $$
declare
  u personel;
  d jsonb := coalesce(p_data, '{}'::jsonb);
  r jsonb;
  k text;
  v_ids text[];
  n int;
begin
  -- 'kode:…' comes from the team code sign-in and only ever works for workers
  if p_email like 'kode:%' then select * into u from personel where kode_staf = substr(p_email, 6) and peran = 'kru' and aktif;
  else select * into u from personel where lower(email) = lower(trim(p_email)) and aktif limit 1; end if;
  if u.kode_staf is null then return jsonb_build_object('ok', false, 'error', 'not_registered', 'email', p_email); end if;

  -- izin per aksi
  if p_action in ('sync') and u.peran not in ('admin', 'lead', 'kru') then raise exception 'forbidden'; end if;
  if p_action in ('summary', 'report') and u.peran not in ('admin', 'lead', 'bod') then raise exception 'forbidden'; end if;
  if p_action in ('tasks', 'task_create', 'task_update', 'issue_update') and u.peran not in ('admin', 'lead') then raise exception 'forbidden'; end if;
  if p_action in ('zone_save', 'bed_save', 'bed_import', 'plant_add', 'plant_move', 'plant_remove', 'send_report') and u.peran <> 'admin' then raise exception 'forbidden'; end if;

  case p_action
  when 'bootstrap' then r := _bootstrap(u) || jsonb_build_object('db', 3, 'species', _spesies_list(), 'planting', _tanam_list());
  when 'recent' then r := jsonb_build_object('recent', _selesai_list());
  when 'team' then r := jsonb_build_object('team', _tim(u));
  when 'summary' then r := _ringkasan();
  when 'sync' then r := jsonb_build_object('result', _simpan(u, d));
  when 'plant' then r := _riwayat(d->>'kode');
  when 'tasks' then
    r := jsonb_build_object('tasks', coalesce((select jsonb_agg(to_jsonb(t) order by t.dibuat) from tugas t
            where t.tgl_rencana = coalesce(nullif(d->>'date', '')::date, _hari_ini())), '[]'::jsonb));
  when 'task_create' then
    if _bersih(d->'jenis_tugas') is null then raise exception 'jenis_tugas wajib'; end if;
    insert into tugas (id, dibuat_oleh, tgl_rencana, jenis_tugas, kode_tanaman, kode_bedeng, zona, ditugaskan_ke, prioritas, rutin_id, catatan)
    values ('TG-' || left(replace(gen_random_uuid()::text, '-', ''), 8), u.kode_staf, coalesce(nullif(d->>'tgl_rencana', '')::date, _hari_ini()),
      _bersih(d->'jenis_tugas'), _bersih(d->'kode_tanaman'), _bersih(d->'kode_bedeng'), _bersih(d->'zona'), _bersih(d->'ditugaskan_ke'),
      coalesce(_bersih(d->'prioritas'), 'Sedang'), _bersih(d->'rutin_id'), _bersih(d->'catatan'))
    returning to_jsonb(tugas.*) into r;
    r := jsonb_build_object('task', r);
  when 'task_update' then
    update tugas set
      status = coalesce(_bersih(d->'status'), status),
      ditugaskan_ke = case when d ? 'ditugaskan_ke' then _bersih(d->'ditugaskan_ke') else ditugaskan_ke end,
      tgl_rencana = coalesce(nullif(d->>'tgl_rencana', '')::date, tgl_rencana),
      prioritas = coalesce(_bersih(d->'prioritas'), prioritas),
      selesai_pada = case when d->>'status' = 'Selesai' then now() else selesai_pada end,
      selesai_oleh = case when d->>'status' = 'Selesai' then u.kode_staf else selesai_oleh end
    where id = d->>'id';
    if not found then raise exception 'tugas tidak ditemukan'; end if;
    r := jsonb_build_object('task', jsonb_build_object('id', d->>'id'));
  when 'issues' then r := jsonb_build_object('issues', _masalah_list());
  when 'issue_update' then
    insert into masalah (id, waktu, kode_staf, email, masalah_id, kode_tanaman, kode_bedeng, zona, jenis_masalah, prioritas, status, catatan)
    select 'MU-' || gen_random_uuid(), now(), u.kode_staf, u.email, f.masalah_id, f.kode_tanaman, f.kode_bedeng, f.zona, f.jenis_masalah,
           coalesce(_bersih(d->'prioritas'), f.prioritas), _bersih(d->'status'), _bersih(d->'catatan')
    from (select * from masalah where masalah_id = d->>'masalah_id' order by waktu limit 1) f;
    if not found then raise exception 'masalah tidak ditemukan'; end if;
    r := jsonb_build_object('result', jsonb_build_object('ok', true));
  when 'report' then r := jsonb_build_object('report', _laporan(coalesce(nullif(d->>'date', '')::date, _hari_ini())));
  when 'zone_save' then
    k := _ke_kode(d->'kode');
    insert into zona (kode_zona, nama, geom, luas_m2) values (k, _bersih(d->'nama'), _bentuk(d->'geom'), null)
    on conflict (kode_zona) do update set geom = excluded.geom, nama = coalesce(excluded.nama, zona.nama), luas_m2 = null;
    r := jsonb_build_object('zones', _zona_list());
  when 'bed_save' then
    k := case when coalesce(d->>'kode', '') = '' then _kode_bedeng_berikut() else _ke_kode(d->'kode') end;
    insert into bedeng (kode_bedeng, zona, jenis_penutup, geom) values (k, _bersih(d->'zona'), _bersih(d->'jenis_penutup'), _bentuk(d->'geom'))
    on conflict (kode_bedeng) do update set geom = excluded.geom, luas_m2 = null,
      zona = coalesce(excluded.zona, bedeng.zona), jenis_penutup = coalesce(excluded.jenis_penutup, bedeng.jenis_penutup);
    r := jsonb_build_object('beds', _bedeng_list());
  when 'bed_import' then
    if jsonb_typeof(d->'items') <> 'array' or jsonb_array_length(d->'items') not between 1 and 200 then raise exception 'Kirim 1-200 bedeng per batch.'; end if;
    insert into bedeng (kode_bedeng, zona, jenis_penutup, geom)
    select _ke_kode(it->'kode'), _bersih(it->'zona'), _bersih(it->'jenis_penutup'), _bentuk(it->'geom') from jsonb_array_elements(d->'items') it
    on conflict (kode_bedeng) do update set geom = excluded.geom, luas_m2 = null,
      zona = coalesce(bedeng.zona, excluded.zona), jenis_penutup = coalesce(bedeng.jenis_penutup, excluded.jenis_penutup);
    get diagnostics n = row_count;
    r := jsonb_build_object('result', jsonb_build_object('saved', n));
  when 'plant_add' then
    if _bersih(d->'spesies') is null then raise exception 'Isi spesies tanaman.'; end if;
    if _angka(d->'lat') is null or _angka(d->'lon') is null then raise exception 'Lokasi tidak valid.'; end if;
    k := coalesce(_bersih(d->'kode'), _kode_tanaman_berikut());
    if k !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,19}$' then raise exception 'Kode tanaman tidak valid (huruf/angka, maks. 20).'; end if;
    if exists (select 1 from tanaman where kode_tanaman = k) then raise exception 'Kode % sudah dipakai.', k; end if;
    insert into tanaman (kode_tanaman, spesies, zona, kode_bedeng, lat, lon, tgl_tanam, asal_nursery, tinggi_awal_cm, paparan_matahari, status)
    values (k, _bersih(d->'spesies'), _bersih(d->'zona'), _bersih(d->'kode_bedeng'), round(_angka(d->'lat'), 7), round(_angka(d->'lon'), 7),
      coalesce(nullif(d->>'tgl_tanam', '')::date, _hari_ini()), _bersih(d->'asal_nursery'), _angka(d->'tinggi_awal_cm'), _bersih(d->'paparan_matahari'), 'hidup');
    select jsonb_build_object('k', kode_tanaman, 's', spesies, 'z', zona, 'la', lat, 'lo', lon, 'st', 'hidup', 'sk', '', 'hs', '', 'mt', 0, 'pp', '')
      into r from tanaman where kode_tanaman = k;
    r := jsonb_build_object('plant', r);
  when 'plant_move' then
    if _angka(d->'lat') is null or _angka(d->'lon') is null then raise exception 'Lokasi tidak valid.'; end if;
    update tanaman set lat = round(_angka(d->'lat'), 7), lon = round(_angka(d->'lon'), 7) where kode_tanaman = d->>'kode';
    if not found then raise exception 'Tanaman % tidak ada di tab Tanaman.', d->>'kode'; end if;
    r := jsonb_build_object('result', jsonb_build_object('kode', d->>'kode'));
  when 'plant_remove' then
    v_ids := coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(d->'kodes') = 'array' then d->'kodes' else jsonb_build_array(d->'kode') end)), '{}');
    if cardinality(v_ids) = 0 then raise exception 'Tidak ada tanaman dipilih.'; end if;
    if cardinality(v_ids) > 500 then raise exception 'Maksimal 500 tanaman sekali hapus.'; end if;
    if d->>'mode' = 'hapus' then
      delete from tanaman where kode_tanaman = any(v_ids);
    elsif d->>'mode' in ('mati', 'dibongkar', 'hidup') then
      update tanaman set status = d->>'mode', tgl_status = _hari_ini(), status_oleh = u.kode_staf where kode_tanaman = any(v_ids);
    else raise exception 'Pilihan tidak dikenal.';
    end if;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Tidak ditemukan di tab Tanaman: %', array_to_string(v_ids[1:5], ', '); end if;
    r := jsonb_build_object('result', jsonb_build_object('changed', n, 'mode', d->>'mode',
           'missing', to_jsonb(array(select x from unnest(v_ids) x where d->>'mode' <> 'hapus' and not exists (select 1 from tanaman where kode_tanaman = x)))));
  when 'send_report' then r := jsonb_build_object('report', _laporan(_hari_ini()), 'email', (select string_agg(email, ',') from personel where peran = 'admin' and aktif));
  else raise exception 'unknown_action: %', p_action;
  end case;
  return jsonb_build_object('ok', true) || r;
end $$;

-- Sign-in with the team code: every try is counted, then the names of the workers are shown.
create table if not exists percobaan_masuk (dari text not null, waktu timestamptz not null default now());
alter table percobaan_masuk enable row level security;
revoke all on percobaan_masuk from anon, authenticated;
grant all on percobaan_masuk to service_role;

create or replace function masuk_coba(p_dari text) returns boolean language plpgsql set search_path = public, extensions as $$
begin
  perform pg_advisory_xact_lock(731001);
  delete from percobaan_masuk where waktu < now() - interval '1 hour';
  if (select count(*) from percobaan_masuk where dari = p_dari and waktu > now() - interval '15 minutes') >= 10
     or (select count(*) from percobaan_masuk) >= 300 then return false; end if;
  insert into percobaan_masuk (dari) values (p_dari);
  return true;
end $$;

create or replace function masuk_nama(p_dari text) returns jsonb language plpgsql set search_path = public, extensions as $$
begin
  delete from percobaan_masuk where dari = p_dari;
  return coalesce((select jsonb_agg(jsonb_build_object('k', kode_staf, 'n', nama) order by nama) from personel where peran = 'kru' and aktif), '[]'::jsonb);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'public' and p.proname in ('api', '_simpan', '_masalah_list', '_masalah_json', '_kerja_json', '_selesai_list', '_tim', '_spesies_list', '_tanam_list', 'masuk_coba', 'masuk_nama') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
select 'Done. Close the phone site and open it again.' as result;
