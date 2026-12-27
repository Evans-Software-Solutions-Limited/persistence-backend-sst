/**
 * Just enough of Supabase for the repo's real migrations to apply on PGlite:
 * the API roles with the grants Supabase gives them on `public`, a GoTrue-shaped
 * `auth.users` with `auth.uid()`, the storage helpers RLS policies call, and a
 * no-op `net.http_post` (pg_net).
 */

import { readdir, readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";

export const SUPABASE_STUBS = `
create role anon; create role authenticated; create role service_role bypassrls;
create role supabase_auth_admin; create role authenticator; create role supabase_admin;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema extensions;
create extension pgcrypto schema extensions;
create extension "uuid-ossp" schema extensions;
create schema auth;
create table auth.users (
  instance_id uuid, id uuid primary key, aud varchar(255), role varchar(255),
  email varchar(255), encrypted_password varchar(255), email_confirmed_at timestamptz,
  invited_at timestamptz, confirmation_token varchar(255), confirmation_sent_at timestamptz,
  recovery_token varchar(255), recovery_sent_at timestamptz, email_change_token_new varchar(255),
  email_change varchar(255), email_change_sent_at timestamptz, last_sign_in_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, is_super_admin boolean,
  created_at timestamptz, updated_at timestamptz, phone text, phone_confirmed_at timestamptz,
  phone_change text default '', phone_change_token varchar(255) default '',
  phone_change_sent_at timestamptz, email_change_token_current varchar(255) default '',
  email_change_confirm_status smallint default 0, banned_until timestamptz,
  reauthentication_token varchar(255) default '', reauthentication_sent_at timestamptz,
  is_sso_user boolean not null default false, deleted_at timestamptz,
  is_anonymous boolean not null default false
);
grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
grant all on auth.users to supabase_auth_admin;
create unique index users_email_partial_key on auth.users (email) where is_sso_user = false;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '')::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.email() returns text language sql stable as $$ select null::text $$;
create schema storage;
create table storage.buckets (id text primary key, name text, owner uuid, public boolean default false, created_at timestamptz default now(), updated_at timestamptz default now(), file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, created_at timestamptz default now(), updated_at timestamptz default now(), last_accessed_at timestamptz, metadata jsonb);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
create function storage.filename(name text) returns text language sql as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
create function storage.extension(name text) returns text language sql as $$ select split_part(name, '.', 2) $$;
create schema net;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1000) returns bigint language sql as $$ select 1::bigint $$;
create publication supabase_realtime;
`;

const MIGRATIONS = new URL(
  "../../../../../supabase/migrations/",
  import.meta.url,
);

/**
 * Applies every migration in order, or only those before a timestamp;
 * extensions PGlite lacks are skipped.
 */
export async function applyRealMigrations(
  pg: PGlite,
  before = "99999999999999",
): Promise<number> {
  await pg.exec(SUPABASE_STUBS);
  const files = (await readdir(MIGRATIONS))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (file.slice(0, 14) >= before) break;
    const text = (await readFile(new URL(file, MIGRATIONS), "utf8")).replace(
      /CREATE EXTENSION IF NOT EXISTS "?(pgtap|pg_net|pg_cron)"?[^;]*;/gi,
      "",
    );
    try {
      await pg.exec(text);
    } catch (err) {
      throw new Error(`${file}: ${(err as Error).message}`, { cause: err });
    }
  }
  return files.length;
}
