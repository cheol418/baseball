-- 회원의 선수 보관함.
--
-- 받는 개인정보는 카카오·네이버의 회원번호뿐이고 Supabase의 auth.users에 산다.
-- 여기 두 표는 게임 기록만 담는다. 계정을 지우면 함께 지워진다(on delete cascade).
--
-- 화면은 표에 직접 쓰지 못한다. 쓰는 길은 아래 함수뿐이라 크기와 개수가 늘 지켜진다.

create table public.saves (
  user_id  uuid    not null references auth.users (id) on delete cascade,
  id       text    not null check (length(id) between 1 and 120),
  -- 세이브의 savedAt. 몇 번째 판인지를 이 값으로 가린다
  saved_at bigint  not null,
  -- 지운 선수는 자리만 남긴다. 줄을 없애면 다른 기기가 다시 올려 되살아난다
  gone     boolean not null default false,
  data     jsonb,
  primary key (user_id, id),
  check (gone = (data is null))
);

-- 도감과 홈런 더비. 세이브를 지워도 남는 기록이라 따로 둔다
create table public.books (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  codex      jsonb       not null,
  derby      jsonb       not null,
  updated_at timestamptz not null default now()
);

alter table public.saves enable row level security;
alter table public.books enable row level security;

create policy "내 선수만 본다" on public.saves for select to authenticated using ((select auth.uid()) = user_id);
create policy "내 도감만 본다" on public.books for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.saves, public.books from public, anon, authenticated;
grant select on public.saves, public.books to authenticated;

-- 선수 하나를 올린다. **내가 알던 판(p_base) 위에만 쓴다.**
-- 그새 다른 기기가 올렸으면 아무것도 바꾸지 않고 false를 준다.
create function public.put_save(p_id text, p_data jsonb, p_saved_at bigint, p_base bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  cur public.saves;
begin
  if me is null then raise exception 'NOT_LOGGED_IN'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_data ->> 'id' is distinct from p_id then raise exception 'BAD_SAVE'; end if;
  -- 긴 커리어가 300KB다
  if octet_length(p_data::text) > 1000000 then raise exception 'TOO_BIG'; end if;

  -- 같은 회원의 쓰기는 한 줄로 세운다. 그래야 개수와 판을 믿을 수 있다
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into cur from public.saves where user_id = me and id = p_id;

  if cur.id is not null and not cur.gone and cur.saved_at is distinct from p_base then return false; end if;
  if (cur.id is null or cur.gone)
     and (select count(*) from public.saves where user_id = me and not gone) >= 60 then raise exception 'TOO_MANY'; end if;

  insert into public.saves (user_id, id, saved_at, gone, data) values (me, p_id, p_saved_at, false, p_data)
  on conflict (user_id, id) do update set saved_at = excluded.saved_at, gone = false, data = excluded.data;
  return true;
end $$;

-- 선수를 지운다. 다른 기기에서 더 진행한 선수면 지우지 않고 false
create function public.drop_save(p_id text, p_base bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  cur public.saves;
begin
  if me is null then raise exception 'NOT_LOGGED_IN'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into cur from public.saves where user_id = me and id = p_id;
  if cur.id is null or cur.gone then return true; end if;
  if cur.saved_at is distinct from p_base then return false; end if;
  update public.saves set gone = true, data = null, saved_at = (extract(epoch from now()) * 1000)::bigint
    where user_id = me and id = p_id;
  -- 지운 자리는 최근 300개만 남긴다
  delete from public.saves s where s.user_id = me and s.gone and s.id not in (
    select k.id from public.saves k where k.user_id = me and k.gone order by k.saved_at desc, k.id limit 300);
  return true;
end $$;

create function public.put_book(p_codex jsonb, p_derby jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_LOGGED_IN'; end if;
  if p_codex is null or p_derby is null or octet_length(p_codex::text) + octet_length(p_derby::text) > 500000 then raise exception 'TOO_BIG'; end if;
  insert into public.books (user_id, codex, derby) values (me, p_codex, p_derby)
  on conflict (user_id) do update set codex = excluded.codex, derby = excluded.derby, updated_at = now();
end $$;

-- 탈퇴. 회원과 함께 위의 두 표도 비워진다. 두 스토어가 앱 안에서 지울 수 있기를 요구한다
create function public.delete_me()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'NOT_LOGGED_IN'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.put_save(text, jsonb, bigint, bigint), public.drop_save(text, bigint),
  public.put_book(jsonb, jsonb), public.delete_me() from public, anon;
grant execute on function public.put_save(text, jsonb, bigint, bigint), public.drop_save(text, bigint),
  public.put_book(jsonb, jsonb), public.delete_me() to authenticated;

-- 무료 플랜이 멈추지 않게 밖에서 부르는 자리(.github/workflows/db-awake.yml). 아무것도 읽거나 쓰지 않는다
create function public.ping() returns boolean language sql stable set search_path = '' as $$ select true $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
