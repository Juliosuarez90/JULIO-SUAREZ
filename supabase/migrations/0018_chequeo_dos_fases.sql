-- supabase/migrations/0018_chequeo_dos_fases.sql

create or replace function iniciar_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_encargado_id uuid,
  p_notas_pertenencias text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_chequeo_id uuid;
  v_lavador uuid;
begin
  if array_length(p_lavadores, 1) is null then
    raise exception 'Debe indicar al menos un lavador';
  end if;

  if p_encargado_id is null then
    raise exception 'Debe indicar un encargado';
  end if;

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por, encargado_id, notas_pertenencias)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por, p_encargado_id, p_notas_pertenencias)
  returning id into v_chequeo_id;

  foreach v_lavador in array p_lavadores loop
    insert into chequeo_lavadores (chequeo_id, lavador_id)
    values (v_chequeo_id, v_lavador);
  end loop;

  return v_chequeo_id;
end;
$$;

grant execute on function iniciar_chequeo(uuid, text, uuid, uuid[], uuid, text) to authenticated, service_role;

create or replace function completar_checklist_chequeo(
  p_chequeo_id uuid,
  p_registrado_por uuid,
  p_items jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_item_id uuid;
  v_descripcion_falla text;
  v_vehiculo_id uuid;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe evaluar al menos un punto del checklist';
  end if;

  select vehiculo_id into v_vehiculo_id from chequeos where id = p_chequeo_id;
  if v_vehiculo_id is null then
    raise exception 'Chequeo no encontrado';
  end if;

  if exists (select 1 from chequeo_items where chequeo_id = p_chequeo_id) then
    raise exception 'Este chequeo ya tiene el checklist completado';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_descripcion_falla := v_item->>'descripcion_falla';

    if (v_item->>'resultado') = 'corregir' and coalesce(trim(v_descripcion_falla), '') = '' then
      raise exception 'Debe indicar una descripción de falla para cada punto marcado como Corregir';
    end if;

    insert into chequeo_items (chequeo_id, punto_checklist_id, resultado)
    values (
      p_chequeo_id,
      (v_item->>'punto_checklist_id')::uuid,
      (v_item->>'resultado')::resultado_checklist
    )
    returning id into v_item_id;

    if (v_item->>'resultado') = 'corregir' then
      insert into fallas (chequeo_item_id, vehiculo_id, descripcion, reportado_por, estado)
      values (v_item_id, v_vehiculo_id, v_descripcion_falla, p_registrado_por, 'abierta');
    end if;
  end loop;
end;
$$;

grant execute on function completar_checklist_chequeo(uuid, uuid, jsonb) to authenticated, service_role;

revoke execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text) from authenticated;

-- Postgres grants EXECUTE to PUBLIC by default on every new function
-- unless explicitly revoked (see 0016_revoke_public_execute.sql), and
-- `anon` inherits from PUBLIC locally. Separately, Supabase Cloud
-- auto-grants EXECUTE on every new public function directly to
-- anon/authenticated/service_role at the schema level, regardless of what
-- this migration's own `grant execute ... to` statements above say (see
-- 0017_revoke_anon_execute.sql for the full investigation). Both revokes
-- are needed — PUBLIC to close the gap locally, `anon` directly to close
-- it on Cloud — otherwise an unauthenticated caller with only the anon
-- key could call these security definer RPCs directly, bypassing RLS.
revoke execute on function iniciar_chequeo(uuid, text, uuid, uuid[], uuid, text) from public;
revoke execute on function completar_checklist_chequeo(uuid, uuid, jsonb) from public;
revoke execute on function iniciar_chequeo(uuid, text, uuid, uuid[], uuid, text) from anon;
revoke execute on function completar_checklist_chequeo(uuid, uuid, jsonb) from anon;
