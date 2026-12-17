-- French Coach: storage for opt-in location sharing.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run. Run it once.
-- The app only ever stores an encrypted blob per private link. The decryption key never leaves the people's
-- devices (it lives in the link after the # sign), so even the database owner cannot read anyone's location.

create table if not exists public.locations (
  id         text primary key check (id ~ '^[A-Za-z0-9_-]{16,64}$'),
  data       text not null check (length(data) < 2048),
  updated_at timestamptz not null default now()
);

-- Nobody can read or list the table directly; the app goes only through the two functions below.
alter table public.locations enable row level security;
revoke all on public.locations from anon, authenticated;

-- Save the latest encrypted position for one private link (and clean up links unused for 7 days).
create or replace function public.put_loc(p_id text, p_data text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into locations (id, data, updated_at) values (p_id, p_data, now())
  on conflict (id) do update set data = excluded.data, updated_at = now();
  delete from locations where updated_at < now() - interval '7 days';
end $$;

-- Read the latest encrypted position for one private link (you must already know its id).
create or replace function public.get_loc(p_id text)
returns text language sql security definer set search_path = public stable as $$
  select data from locations where id = p_id;
$$;

revoke all on function public.put_loc(text, text) from public;
revoke all on function public.get_loc(text) from public;
grant execute on function public.put_loc(text, text) to anon;
grant execute on function public.get_loc(text) to anon;
