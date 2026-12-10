-- Supabase Schema for TextToWorld AI
-- Run this SQL in your Supabase SQL Editor

create extension if not exists "pgcrypto";

create table if not exists public.worlds (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  prompt text not null,
  style text not null default 'Fantasy',
  scene_spec jsonb not null,
  is_featured boolean not null default false,
  views integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_worlds_created_at on public.worlds (created_at desc);

alter table public.worlds enable row level security;

-- Allow public read/write for demo/anonymous worlds if using anon key,
-- or rely on SUPABASE_SERVICE_ROLE_KEY on the Express backend.
create policy "Allow public read of worlds"
  on public.worlds for select
  using (true);

create policy "Allow public insert of worlds"
  on public.worlds for insert
  with check (true);

create policy "Allow public update of worlds"
  on public.worlds for update
  using (true);

create policy "Allow public delete of worlds"
  on public.worlds for delete
  using (true);
