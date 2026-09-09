-- Fuori Rotta — schema Supabase (versione senza push in background: dato
-- che l'uso reale è PC + iPad + iPhone, non tutti installati come app in
-- standalone, il push su iOS non sarebbe comunque affidabile — vedi
-- DEPLOY.md. Il radar di prossimità resta quello della PWA, attivo ad app
-- aperta, sincronizzato su tutti i device tramite queste tabelle.
--
-- Incolla ed esegui nel SQL editor di Supabase (Project → SQL Editor → New query).

create extension if not exists "pgcrypto";

-- ---------- Luoghi ----------
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  category text not null default 'other',
  accessibility text not null default 'unknown',
  source text not null default 'manual',
  notes text default '',
  tags text[] default '{}',
  visited boolean not null default false,
  visit_count integer not null default 0,
  last_visited timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists places_user_idx on public.places (user_id);

alter table public.places enable row level security;

drop policy if exists "places_select_own" on public.places;
create policy "places_select_own" on public.places
  for select using (auth.uid() = user_id);
drop policy if exists "places_insert_own" on public.places;
create policy "places_insert_own" on public.places
  for insert with check (auth.uid() = user_id);
drop policy if exists "places_update_own" on public.places;
create policy "places_update_own" on public.places
  for update using (auth.uid() = user_id);
drop policy if exists "places_delete_own" on public.places;
create policy "places_delete_own" on public.places
  for delete using (auth.uid() = user_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_places_updated_at on public.places;
create trigger trg_places_updated_at
  before update on public.places
  for each row execute function public.set_updated_at();

-- ---------- Impostazioni utente ----------
-- Sincronizza raggio radar, velocità media e punto "Casa" tra PC/iPad/iPhone
-- (prima vivevano solo nel localStorage del singolo device).
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  radius_km integer not null default 10,
  travel_speed_kmh integer not null default 45,
  home_lat double precision,
  home_lng double precision
);

alter table public.user_settings enable row level security;

drop policy if exists "settings_all_own" on public.user_settings;
create policy "settings_all_own" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- Token per accesso da agenti IA (MCP / REST) ----------
-- Non è la sessione di login dell'app: è una chiave a lunga scadenza che un
-- agente (GPT, Mistral, Hermes, un server MCP, ecc.) usa per chiamare
-- /api/places senza login interattivo. Si genera dall'app (Impostazioni),
-- si salva solo l'hash — il valore in chiaro lo vede l'utente una volta sola
-- al momento della generazione.
create table if not exists public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Agente IA',
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.api_tokens enable row level security;

drop policy if exists "api_tokens_all_own" on public.api_tokens;
create policy "api_tokens_all_own" on public.api_tokens
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- Categorie dei luoghi ----------
-- Seminate coi valori di default al primo avvio (vedi js/categoriesStore.js),
-- poi modificabili dall'utente in Impostazioni. "key" resta stabile anche
-- se cambi il nome visualizzato ("label"), così i luoghi già categorizzati
-- non si "perdono" quando rinomini una categoria.
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  label text not null,
  color text not null default '#8b96a1',
  minutes integer not null default 60,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);

alter table public.categories enable row level security;

drop policy if exists "categories_all_own" on public.categories;
create policy "categories_all_own" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- Tab "News" ----------
-- Candidati scoperti da /api/news-search (RSS di Google News + un modello
-- IA a scelta, configurato sotto). Uno per utente, non condivisi.
create table if not exists public.news_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  summary text,
  source_url text not null,
  source_name text,
  published_at timestamptz,
  suggested_name text,
  suggested_category text,
  suggested_address text,
  suggested_lat double precision,
  suggested_lng double precision,
  status text not null default 'new', -- 'new' | 'added' | 'dismissed'
  created_at timestamptz not null default now(),
  unique (user_id, source_url)
);

alter table public.news_items enable row level security;

drop policy if exists "news_items_all_own" on public.news_items;
create policy "news_items_all_own" on public.news_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Config del provider IA per la tab News — qualunque endpoint compatibile
-- con l'API "chat completions" di OpenAI (OpenAI, OpenRouter, Mistral,
-- Groq, un endpoint locale...). "add column if not exists" così rieseguire
-- questo file su un progetto già esistente resta sicuro.
alter table public.user_settings add column if not exists ai_base_url text;
alter table public.user_settings add column if not exists ai_api_key text;
alter table public.user_settings add column if not exists ai_model text default 'gpt-4o-mini';
alter table public.user_settings add column if not exists news_region_query text default '"Treviso" OR "Veneto"';
