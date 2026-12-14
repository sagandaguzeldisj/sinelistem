-- SineListem güvenli eşitleme kurulumu (v35)
-- Daha önce çalıştırdıysan da bu dosyanın tamamını tekrar çalıştırmak güvenli; verin silinmez.
-- Supabase paneli > SQL Editor > bu dosyanın tamamını yapıştır > Run
-- Sonuç: tabloya doğrudan erişim kapanır; yalnızca eşitleme kodunu bilen
-- kendi kaydını okuyup yazabilir. Kimse kayıtları listeleyemez veya silemez.

create table if not exists public.sinelistem (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.sinelistem enable row level security;

-- Daha önce açılmış tüm izin kurallarını kaldır
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'sinelistem' loop
    execute format('drop policy %I on public.sinelistem', p.policyname);
  end loop;
end $$;

revoke all on public.sinelistem from public, anon, authenticated;

create or replace function public.sinelistem_get(p_code text)
returns jsonb language sql security definer set search_path = '' as $$
  select data::jsonb from public.sinelistem where id = p_code and length(p_code) >= 20;
$$;

-- Kaydı yazar ve yeni "son değişme zamanını" döndürür
drop function if exists public.sinelistem_put(text, jsonb);
create function public.sinelistem_put(p_code text, p_data jsonb)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_ts timestamptz;
begin
  if p_code is null or length(p_code) < 20 or length(p_code) > 200 then
    raise exception 'gecersiz kod';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 2000000 then
    raise exception 'gecersiz veri';
  end if;
  insert into public.sinelistem (id, data, updated_at) values (p_code, p_data, now())
  on conflict (id) do update set data = excluded.data, updated_at = now()
  returning updated_at into v_ts;
  return v_ts;
end $$;

-- Yalnızca "son değişme zamanını" döndürür (birkaç bayt). Uygulama önce buna bakar,
-- değişiklik yoksa tüm listeyi indirmez.
create or replace function public.sinelistem_stamp(p_code text)
returns timestamptz language sql security definer set search_path = '' as $$
  select updated_at from public.sinelistem where id = p_code and length(p_code) >= 20;
$$;

revoke all on function public.sinelistem_get(text) from public;
revoke all on function public.sinelistem_put(text, jsonb) from public;
revoke all on function public.sinelistem_stamp(text) from public;
grant execute on function public.sinelistem_get(text) to anon, authenticated;
grant execute on function public.sinelistem_put(text, jsonb) to anon, authenticated;
grant execute on function public.sinelistem_stamp(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- ÖNEMLİ: Eski eşitleme kodu herkese açık dosyada durduğu için o kaydı sil.
-- Önce tüm cihazlarında yeni koda geç, sonra aşağıdaki satırda
-- ESKI-KOD yerine eski kodunu yaz, baştaki iki tireyi kaldırıp çalıştır:
-- delete from public.sinelistem where id = 'ESKI-KOD';
