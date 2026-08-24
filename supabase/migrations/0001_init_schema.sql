create extension if not exists "pgcrypto";

create table vehiculos (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,
  marca_modelo text not null,
  tipo text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table puntos_checklist (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  orden int not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table productos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  unidad_medida text not null,
  stock_actual numeric not null default 0,
  stock_minimo numeric not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table equipos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  descripcion text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table chequeos (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references vehiculos(id),
  tipo_servicio text not null,
  fecha_hora timestamptz not null default now(),
  registrado_por uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table chequeo_lavadores (
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  usuario_id uuid not null references auth.users(id),
  primary key (chequeo_id, usuario_id)
);

create type resultado_checklist as enum ('excelente', 'corregir');

create table chequeo_items (
  id uuid primary key default gen_random_uuid(),
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  punto_checklist_id uuid not null references puntos_checklist(id),
  resultado resultado_checklist not null,
  nota_pertenencias text
);

create type estado_falla as enum ('abierta', 'resuelta');

create table fallas (
  id uuid primary key default gen_random_uuid(),
  chequeo_item_id uuid references chequeo_items(id),
  vehiculo_id uuid references vehiculos(id),
  equipo_id uuid references equipos(id),
  producto_id uuid references productos(id),
  descripcion text not null,
  fecha timestamptz not null default now(),
  reportado_por uuid not null references auth.users(id),
  estado estado_falla not null default 'abierta',
  created_at timestamptz not null default now()
);

create table falla_fotos (
  id uuid primary key default gen_random_uuid(),
  falla_id uuid not null references fallas(id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now()
);

create table uso_productos (
  id uuid primary key default gen_random_uuid(),
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  producto_id uuid not null references productos(id),
  cantidad numeric not null check (cantidad > 0),
  created_at timestamptz not null default now()
);

create table mantenimientos_equipo (
  id uuid primary key default gen_random_uuid(),
  equipo_id uuid not null references equipos(id),
  fecha timestamptz not null default now(),
  descripcion text not null,
  realizado_por uuid not null references auth.users(id),
  falla_id uuid references fallas(id),
  created_at timestamptz not null default now()
);

alter table vehiculos enable row level security;
alter table puntos_checklist enable row level security;
alter table productos enable row level security;
alter table equipos enable row level security;
alter table chequeos enable row level security;
alter table chequeo_lavadores enable row level security;
alter table chequeo_items enable row level security;
alter table fallas enable row level security;
alter table falla_fotos enable row level security;
alter table uso_productos enable row level security;
alter table mantenimientos_equipo enable row level security;

do $$
declare
  t text;
begin
  for t in select unnest(array[
    'vehiculos','puntos_checklist','productos','equipos','chequeos',
    'chequeo_lavadores','chequeo_items','fallas','falla_fotos',
    'uso_productos','mantenimientos_equipo'
  ])
  loop
    execute format(
      'create policy "authenticated_full_access" on %I for all using (auth.role() = ''authenticated'') with check (auth.role() = ''authenticated'');',
      t
    );
  end loop;
end $$;

-- Recent Supabase Postgres images no longer auto-expose newly created public
-- schema tables to the Data API roles (matches the current Supabase Cloud
-- default; the legacy `auto_expose_new_tables` config toggle is deprecated
-- and scheduled for removal). RLS policies above gate row access, but the
-- underlying table-level privileges must be granted explicitly as well.
grant select, insert, update, delete on
  vehiculos, puntos_checklist, productos, equipos, chequeos,
  chequeo_lavadores, chequeo_items, fallas, falla_fotos,
  uso_productos, mantenimientos_equipo
to authenticated, service_role;

insert into storage.buckets (id, name, public) values ('falla-fotos', 'falla-fotos', false)
on conflict (id) do nothing;

create policy "authenticated_read_falla_fotos" on storage.objects
  for select using (bucket_id = 'falla-fotos' and auth.role() = 'authenticated');
create policy "authenticated_write_falla_fotos" on storage.objects
  for insert with check (bucket_id = 'falla-fotos' and auth.role() = 'authenticated');
