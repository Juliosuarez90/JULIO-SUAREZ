create table lavadores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table lavadores enable row level security;
create policy "authenticated_full_access" on lavadores
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
grant select, insert, update, delete on lavadores to authenticated, service_role;

-- chequeo_lavadores moves from referencing auth.users to referencing the
-- new lavadores roster. No production data exists yet to preserve.
drop table if exists chequeo_lavadores;
create table chequeo_lavadores (
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  lavador_id uuid not null references lavadores(id),
  primary key (chequeo_id, lavador_id)
);
alter table chequeo_lavadores enable row level security;
create policy "authenticated_full_access" on chequeo_lavadores
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
grant select, insert, update, delete on chequeo_lavadores to authenticated, service_role;

-- crear_chequeo: identical body to 0005_security_hardening.sql's version,
-- except the chequeo_lavadores insert now targets lavador_id.
create or replace function crear_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_items jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_chequeo_id uuid;
  v_lavador uuid;
  v_item jsonb;
  v_item_id uuid;
  v_descripcion_falla text;
begin
  if array_length(p_lavadores, 1) is null then
    raise exception 'Debe indicar al menos un lavador';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe evaluar al menos un punto del checklist';
  end if;

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por)
  returning id into v_chequeo_id;

  foreach v_lavador in array p_lavadores loop
    insert into chequeo_lavadores (chequeo_id, lavador_id)
    values (v_chequeo_id, v_lavador);
  end loop;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_descripcion_falla := v_item->>'descripcion_falla';

    if (v_item->>'resultado') = 'corregir' and coalesce(trim(v_descripcion_falla), '') = '' then
      raise exception 'Debe indicar una descripción de falla para cada punto marcado como Corregir';
    end if;

    insert into chequeo_items (chequeo_id, punto_checklist_id, resultado, nota_pertenencias)
    values (
      v_chequeo_id,
      (v_item->>'punto_checklist_id')::uuid,
      (v_item->>'resultado')::resultado_checklist,
      v_item->>'nota_pertenencias'
    )
    returning id into v_item_id;

    if (v_item->>'resultado') = 'corregir' then
      insert into fallas (chequeo_item_id, vehiculo_id, descripcion, reportado_por, estado)
      values (v_item_id, p_vehiculo_id, v_descripcion_falla, p_registrado_por, 'abierta');
    end if;
  end loop;

  return v_chequeo_id;
end;
$$;

grant execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb)
  to authenticated, service_role;
