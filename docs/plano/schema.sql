-- Esquema inicial (Supabase / Postgres). Projeto público, sem pagamento. Acesso por Row Level Security.
-- Horários sempre em timestamptz (UTC). Dinheiro em centavos + moeda.

create extension if not exists pgcrypto;

-- Perfil do usuário (1-1 com auth.users do Supabase)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  temp_unit text not null default 'C' check (temp_unit in ('C','F')),
  speed_unit text not null default 'kn' check (speed_unit in ('kn','kmh')),
  coord_format text not null default 'dm' check (coord_format in ('dd','dm','dms')),
  default_region_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Regiões cobertas (ES, RJ, BA). Conteúdo público, só o admin escreve.
create table regions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,               -- 'es', 'rj', 'ba'
  name text not null,
  min_lat double precision not null,
  max_lat double precision not null,
  min_lon double precision not null,
  max_lon double precision not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bbox_valid check (max_lat > min_lat and max_lon > min_lon)
);
alter table profiles add constraint profiles_region_fk
  foreign key (default_region_id) references regions(id) on delete set null;
create index on profiles (default_region_id);

-- Camadas (TSM, clorofila, correntes...). Catálogo público.
create table layers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,               -- 'sst', 'chl', 'currents', 'ssh'...
  name text not null,
  unit text not null,                      -- '°C', 'mg/m³', 'nós', 'm'
  kind text not null check (kind in ('scalar','vector')),
  default_min real not null,
  default_max real not null,
  palette text not null,
  source_name text not null,               -- crédito exigido pela licença
  source_url text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Cada imagem processada: uma camada, uma região, um horário.
create table layer_images (
  id uuid primary key default gen_random_uuid(),
  layer_id uuid not null references layers(id) on delete cascade,
  region_id uuid not null references regions(id) on delete cascade,
  valid_at timestamptz not null,           -- horário a que o dado se refere (UTC)
  tiles_url text not null,                 -- blocos com o valor codificado (R2)
  grid_url text not null,                  -- grade bruta para consultar pontos
  value_min real not null,
  value_max real not null,
  cloud_fraction real check (cloud_fraction between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (layer_id, region_id, valid_at)   -- o job pode rodar duas vezes sem duplicar
);
create index on layer_images (region_id, layer_id, valid_at desc);

-- Waypoints do usuário
create table waypoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  icon text not null default 'pin',
  note text,
  source text not null default 'manual' check (source in ('manual','map','gpx')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on waypoints (user_id, created_at desc);

-- Condições da água em cada waypoint, uma linha por dia
create table waypoint_conditions (
  id uuid primary key default gen_random_uuid(),
  waypoint_id uuid not null references waypoints(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,  -- para RLS sem join
  day date not null,                       -- dia no fuso America/Sao_Paulo
  sst_c real,
  chl_mg_m3 real,
  current_speed_kn real,
  current_dir_deg real,
  ssh_m real,
  depth_m real,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (waypoint_id, day)
);
create index on waypoint_conditions (user_id);
create index on waypoint_conditions (waypoint_id, day desc);

-- Combinações de camadas salvas
create table saved_maps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  region_id uuid references regions(id) on delete set null,
  base_layer_id uuid not null references layers(id) on delete restrict,
  overlay_layer_id uuid references layers(id) on delete restrict,
  base_range numrange,                     -- faixa escolhida pelo usuário
  overlay_range numrange,
  overlay_opacity real not null default 0.6 check (overlay_opacity between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on saved_maps (user_id);
create index on saved_maps (region_id);
create index on saved_maps (base_layer_id);
create index on saved_maps (overlay_layer_id);

-- ---------- Row Level Security ----------
alter table profiles enable row level security;
alter table regions enable row level security;
alter table layers enable row level security;
alter table layer_images enable row level security;
alter table waypoints enable row level security;
alter table waypoint_conditions enable row level security;
alter table saved_maps enable row level security;

create policy "perfil próprio" on profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

create policy "catálogo público" on regions for select using (true);
create policy "catálogo público" on layers for select using (true);
create policy "imagens públicas" on layer_images for select using (true);

create policy "waypoints próprios" on waypoints
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "condições próprias" on waypoint_conditions
  for select using (user_id = auth.uid());               -- só o job escreve
create policy "mapas próprios" on saved_maps
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Limite anti-abuso: 2.000 waypoints por conta
create or replace function waypoint_limit() returns trigger language plpgsql as $$
begin
  if (select count(*) from waypoints where user_id = new.user_id) >= 2000 then
    raise exception 'limite de 2.000 waypoints por conta';
  end if;
  return new;
end $$;
create trigger waypoint_limit before insert on waypoints
  for each row execute function waypoint_limit();
