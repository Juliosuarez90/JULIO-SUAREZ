create table tipos_servicio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table tipos_servicio enable row level security;

create policy "authenticated_full_access" on tipos_servicio
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

grant select, insert, update, delete on tipos_servicio to authenticated, service_role;
