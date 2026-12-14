-- SineListem güvenli eşitleme kurulumu (v38)
-- Daha önce çalıştırdıysan da bu dosyanın tamamını tekrar çalıştırmak güvenli; verin silinmez.
-- Supabase paneli > SQL Editor > bu dosyanın tamamını yapıştır > Run
-- Sonuç:
--  * Tabloya doğrudan erişim kapalı; yalnızca eşitleme kodunu bilen kendi kaydını okuyup yazabilir.
--  * Her kaydın son 30 eski sürümü saklanır (en fazla yarım saatte bir); yanlışlıkla silinen liste geri getirilebilir.
--  * Toplam kayıt sayısı sınırlı; anahtarı ele geçiren biri depolamayı dolduramaz.
--  * İki cihaz aynı anda yazarsa biri diğerinin değişikliğini ezmez (çakışma kontrolü).

create table if not exists public.sinelistem (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.sinelistem_history (
  hid bigserial primary key,
  id text not null,
  data jsonb not null,
  version_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sinelistem_history_id_idx on public.sinelistem_history (id, hid desc);

alter table public.sinelistem enable row level security;
alter table public.sinelistem_history enable row level security;

-- Daha önce açılmış tüm izin kurallarını kaldır
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('sinelistem', 'sinelistem_history') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

revoke all on public.sinelistem from public, anon, authenticated;
revoke all on public.sinelistem_history from public, anon, authenticated;

create or replace function public.sinelistem_get(p_code text)
returns jsonb language sql security definer set search_path = '' as $$
  select data::jsonb from public.sinelistem where id = p_code and length(p_code) >= 20;
$$;

-- Yalnızca "son değişme zamanını" döndürür (birkaç bayt)
create or replace function public.sinelistem_stamp(p_code text)
returns timestamptz language sql security definer set search_path = '' as $$
  select updated_at from public.sinelistem where id = p_code and length(p_code) >= 20;
$$;

-- Kaydı yazar, eski hali geçmişe saklar ve yeni "son değişme zamanını" döndürür.
-- p_expected verilirse ve buluttaki kayıt o andan sonra başka cihazca değiştirildiyse yazmaz (cakisma).
drop function if exists public.sinelistem_put(text, jsonb);
drop function if exists public.sinelistem_put(text, jsonb, timestamptz);
create function public.sinelistem_put(p_code text, p_data jsonb, p_expected timestamptz default null)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_ts timestamptz;
  v_old jsonb;
  v_old_ts timestamptz;
begin
  if p_code is null or length(p_code) < 20 or length(p_code) > 200 then
    raise exception 'gecersiz kod';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 2000000 then
    raise exception 'gecersiz veri';
  end if;

  select data, updated_at into v_old, v_old_ts from public.sinelistem where id = p_code for update;

  if found then
    if p_expected is not null and v_old_ts is distinct from p_expected then
      raise exception 'cakisma';
    end if;
    -- Eski hali sakla (yarım saatte en fazla bir kez; son 30 sürüm tutulur)
    if not exists (select 1 from public.sinelistem_history h
                   where h.id = p_code and h.created_at > now() - interval '30 minutes') then
      insert into public.sinelistem_history (id, data, version_at) values (p_code, v_old, v_old_ts);
      delete from public.sinelistem_history
       where id = p_code
         and hid not in (select hid from public.sinelistem_history where id = p_code order by hid desc limit 30);
    end if;
    update public.sinelistem set data = p_data, updated_at = now() where id = p_code
    returning updated_at into v_ts;
  else
    -- Kişisel kullanım için yeterli; başkasının depolamayı doldurmasını engeller
    if (select count(*) from public.sinelistem) >= 20 then
      raise exception 'kayit siniri';
    end if;
    insert into public.sinelistem (id, data, updated_at) values (p_code, p_data, now())
    returning updated_at into v_ts;
  end if;
  return v_ts;
end $$;

-- Saklanan eski sürümlerin listesi (yalnızca zamanları)
create or replace function public.sinelistem_history_list(p_code text)
returns table (hid bigint, version_at timestamptz)
language sql security definer set search_path = '' as $$
  select h.hid, h.version_at from public.sinelistem_history h
  where h.id = p_code and length(p_code) >= 20
  order by h.hid desc limit 30;
$$;

-- Tek bir eski sürümün içeriği
create or replace function public.sinelistem_history_get(p_code text, p_hid bigint)
returns jsonb language sql security definer set search_path = '' as $$
  select h.data from public.sinelistem_history h
  where h.id = p_code and h.hid = p_hid and length(p_code) >= 20;
$$;

revoke all on function public.sinelistem_get(text) from public;
revoke all on function public.sinelistem_stamp(text) from public;
revoke all on function public.sinelistem_put(text, jsonb, timestamptz) from public;
revoke all on function public.sinelistem_history_list(text) from public;
revoke all on function public.sinelistem_history_get(text, bigint) from public;
grant execute on function public.sinelistem_get(text) to anon, authenticated;
grant execute on function public.sinelistem_stamp(text) to anon, authenticated;
grant execute on function public.sinelistem_put(text, jsonb, timestamptz) to anon, authenticated;
grant execute on function public.sinelistem_history_list(text) to anon, authenticated;
grant execute on function public.sinelistem_history_get(text, bigint) to anon, authenticated;

notify pgrst, 'reload schema';

-- ÖNEMLİ: Eski eşitleme kodu bir zamanlar herkese açık dosyada durduğu için o kaydı sil.
-- Önce tüm cihazlarında yeni koda geç, sonra aşağıdaki satırda
-- ESKI-KOD yerine eski kodunu yaz, baştaki iki tireyi kaldırıp çalıştır:
-- delete from public.sinelistem where id = 'ESKI-KOD';
--
-- Kaç kayıt olduğunu görmek için (yalnızca sayı; içerik göstermez):
-- select count(*) from public.sinelistem;
