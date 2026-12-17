#!/bin/sh
# Runs once, the first time the database volume is created.
# The app stores only an encrypted blob per private link; the decryption key never reaches this server.
set -e
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v authpw="$AUTHENTICATOR_PASSWORD" <<'EOSQL'
-- Private table: not reachable through the API.
create schema private;
create table private.locations (
  id         text primary key check (id ~ '^[A-Za-z0-9_-]{16,64}$'),
  data       text not null check (length(data) < 2048),
  updated_at timestamptz not null default now()
);

-- Public API: only these two functions exist in the "api" schema PostgREST exposes.
create schema api;

create function api.put_loc(p_id text, p_data text)
returns void language plpgsql security definer set search_path = private, pg_temp as $$
begin
  insert into private.locations (id, data, updated_at) values (p_id, p_data, now())
  on conflict (id) do update set data = excluded.data, updated_at = now();
  delete from private.locations where updated_at < now() - interval '7 days';
end $$;

create function api.get_loc(p_id text)
returns text language sql security definer stable set search_path = private, pg_temp as $$
  select data from private.locations where id = p_id;
$$;

-- Roles: PostgREST logs in as "authenticator" and acts as "web_anon", which may only call the two functions.
create role web_anon nologin;
create role authenticator noinherit login password :'authpw';
grant web_anon to authenticator;

revoke all on schema private from public;
revoke all on all functions in schema api from public;
grant usage on schema api to web_anon;
grant execute on function api.put_loc(text, text), api.get_loc(text) to web_anon;
EOSQL
