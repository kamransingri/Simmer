-- Simmer's account storage. Run once in a new Supabase project: SQL Editor, paste all of this, Run.
-- Running it again is safe: it changes nothing that is already there.

-- One row per person: everything they keep in Simmer, and which photo file belongs to which recipe.
create table if not exists public.boxes (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (octet_length(data::text) < 10000000),
  photos jsonb not null default '{}'::jsonb check (octet_length(photos::text) < 1000000),
  -- Goes up by one with every save, so a device can tell that another one saved first.
  revision bigint not null default 1,
  saved_at timestamptz not null default now()
);

-- The database numbers and dates each save itself, so a device can't get either wrong.
create or replace function public.number_box_save() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := case when tg_op = 'UPDATE' then old.revision + 1 else 1 end;
  new.saved_at := now();
  return new;
end;
$$;

create or replace trigger number_box_save before insert or update on public.boxes
  for each row execute function public.number_box_save();

-- Each person can reach only their own row. Someone who isn't signed in can reach nothing.
alter table public.boxes enable row level security;
revoke all on table public.boxes from anon, authenticated;
grant select, insert, update on table public.boxes to authenticated;

drop policy if exists "Read your own box" on public.boxes;
create policy "Read your own box" on public.boxes for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Start your own box" on public.boxes;
create policy "Start your own box" on public.boxes for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "Change your own box" on public.boxes;
create policy "Change your own box" on public.boxes for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Photos: a private bucket where each person has a folder named after their account number.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "See your own photos" on storage.objects;
create policy "See your own photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Add your own photos" on storage.objects;
create policy "Add your own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Remove your own photos" on storage.objects;
create policy "Remove your own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- "Delete my account" in the app. It can only ever delete the person who calls it; their box goes with them.
create or replace function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
