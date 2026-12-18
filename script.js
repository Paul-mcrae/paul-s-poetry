-- PAUL'S POETRY: initial Supabase schema
-- Run this in Supabase SQL Editor. Review before running on a database with existing data.

create extension if not exists pgcrypto;

create table if not exists public.pp_poems (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 20000),
  is_premium boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.pp_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.pp_likes (
  id uuid primary key default gen_random_uuid(),
  poem_id uuid not null references public.pp_poems(id) on delete cascade,
  reader_id uuid not null,
  created_at timestamptz not null default now(),
  unique(poem_id, reader_id)
);

create table if not exists public.pp_comments (
  id uuid primary key default gen_random_uuid(),
  poem_id uuid not null references public.pp_poems(id) on delete cascade,
  reader_id uuid not null,
  display_name text not null default 'Reader' check (char_length(display_name) between 1 and 40),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.pp_visitor_sessions (
  reader_id uuid primary key,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  visit_count bigint not null default 1
);

create or replace function public.pp_is_admin()
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists(select 1 from public.pp_admins where user_id = auth.uid());
$$;

alter table public.pp_poems enable row level security;
alter table public.pp_admins enable row level security;
alter table public.pp_likes enable row level security;
alter table public.pp_comments enable row level security;
alter table public.pp_visitor_sessions enable row level security;

drop policy if exists "Read poems" on public.pp_poems;
create policy "Read poems" on public.pp_poems for select to anon, authenticated using (not is_premium or public.pp_is_admin());
drop policy if exists "Admins insert poems" on public.pp_poems;
create policy "Admins insert poems" on public.pp_poems for insert to authenticated with check (public.pp_is_admin());
drop policy if exists "Admins update poems" on public.pp_poems;
create policy "Admins update poems" on public.pp_poems for update to authenticated using (public.pp_is_admin()) with check (public.pp_is_admin());
drop policy if exists "Admins delete poems" on public.pp_poems;
create policy "Admins delete poems" on public.pp_poems for delete to authenticated using (public.pp_is_admin());

drop policy if exists "Admin can read own admin row" on public.pp_admins;
create policy "Admin can read own admin row" on public.pp_admins for select to authenticated using (user_id = auth.uid());

drop policy if exists "Read likes" on public.pp_likes;
create policy "Read likes" on public.pp_likes for select to anon, authenticated using (true);
drop policy if exists "Add likes" on public.pp_likes;
create policy "Add likes" on public.pp_likes for insert to anon, authenticated with check (true);
drop policy if exists "Remove likes" on public.pp_likes;
create policy "Remove likes" on public.pp_likes for delete to anon, authenticated using (true);

drop policy if exists "Read comments" on public.pp_comments;
create policy "Read comments" on public.pp_comments for select to anon, authenticated using (true);
drop policy if exists "Post comments" on public.pp_comments;
create policy "Post comments" on public.pp_comments for insert to anon, authenticated with check (
  char_length(body) between 1 and 1000 and char_length(display_name) between 1 and 40
);
drop policy if exists "Admins delete comments" on public.pp_comments;
create policy "Admins delete comments" on public.pp_comments for delete to authenticated using (public.pp_is_admin());

-- Tracks anonymous browser IDs only. No IP address or real-world identity is collected.
create or replace function public.pp_track_visit(p_reader_id uuid)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare result jsonb;
begin
  insert into public.pp_visitor_sessions(reader_id, first_seen, last_seen, visit_count)
  values (p_reader_id, now(), now(), 1)
  on conflict (reader_id) do update
    set visit_count = public.pp_visitor_sessions.visit_count +
      case when public.pp_visitor_sessions.last_seen < now() - interval '30 minutes' then 1 else 0 end,
        last_seen = now();

  select jsonb_build_object(
    'total_visits', coalesce(sum(visit_count),0),
    'unique_readers', count(*),
    'online_readers', count(*) filter (where last_seen > now() - interval '5 minutes')
  ) into result
  from public.pp_visitor_sessions;
  return result;
end;
$$;

create or replace function public.pp_public_stats()
returns jsonb language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'total_visits', coalesce(sum(visit_count),0),
    'unique_readers', count(*),
    'online_readers', count(*) filter (where last_seen > now() - interval '5 minutes')
  )
  from public.pp_visitor_sessions;
$$;

grant usage on schema public to anon, authenticated;
grant select on public.pp_poems, public.pp_likes, public.pp_comments to anon, authenticated;
grant insert, delete on public.pp_likes to anon, authenticated;
grant insert on public.pp_comments to anon, authenticated;
grant select on public.pp_admins to authenticated;
grant insert, update, delete on public.pp_poems to authenticated;
grant delete on public.pp_comments to authenticated;
grant execute on function public.pp_track_visit(uuid) to anon, authenticated;
grant execute on function public.pp_public_stats() to anon, authenticated;
grant execute on function public.pp_is_admin() to authenticated;


-- Import the ten starter poems from the previous website.
insert into public.pp_poems(title, body, is_premium)
select v.title, v.body, false
from (values
 ('THE COFFEE WE SHARE', 'I wake before the kettle sings your name,\nYou shuffle in, your hair a tangled crown,\nYou steal my mug and never put it down.'),
 ('HOW YOU FOLD MY SHIRTS', 'You fold my shirts like you mean it,\nNot perfect, but with care in each crease.'),
 ('YOUR KEYS ON MY TABLE', 'Your keys land loud on my table,\nA jingle that means you are home.'),
 ('GROCERY LIST LOVE', 'We write our grocery list on the back of bills,\nYour handwriting big, mine small.'),
 ('WE COOK UGLY RICE', 'We cook rice that always sticks a bit,\nBut perfect evenings we have.'),
 ('THE DISHES AT MIDNIGHT', 'We do dishes at midnight again,\nBecause we procrastinated all day.'),
 ('NIGHT BUS YOUR HEAD ON MY SHOULDER', 'The night bus smells of diesel,\nYour head finds my shoulder.'),
 ('YOUR UMBRELLA IS TOO SMALL', 'Your umbrella is too small for two,\nWe both get wet, but never let go.'),
 ('HOW YOU STEAL MY HOODIE', 'You steal my hoodie every cold morning,\nAnd you are right, it does.'),
 ('THE WAY YOU CHARGE MY PHONE', 'My phone dies always at eleven percent,\nYou charge my chaos with your calm.')
) as v(title, body)
where not exists (select 1 from public.pp_poems p where p.title = v.title);

-- After creating the administrator in Authentication > Users, run:
-- insert into public.pp_admins(user_id)
-- values ('PASTE-THE-ADMIN-AUTH-USER-UUID-HERE');
--
-- IMPORTANT:
-- This starter schema allows public comments and browser-based anonymous reactions.
-- Add moderation/rate-limiting or account verification before a high-traffic public launch.
-- PRO payments and subscription entitlements are intentionally NOT enabled by this script.
   
