-- Pertenencias encontradas moves from per-checklist-item to one note per
-- chequeo: the "Excelente"/"Corregir" pair no longer carries its own
-- belongings field, and crear_chequeo gains a single p_notas_pertenencias
-- parameter instead. chequeo_items.nota_pertenencias is left in place
-- (unused going forward, nullable) rather than dropped, since removing a
-- column is a separate, more permanent decision than this UI change.
alter table chequeos add column notas_pertenencias text;

drop function if exists crear_chequeo(uuid, text, uuid, uuid[], jsonb);

create or replace function crear_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_items jsonb,
  p_notas_pertenencias text default null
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

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por, notas_pertenencias)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por, p_notas_pertenencias)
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

    insert into chequeo_items (chequeo_id, punto_checklist_id, resultado)
    values (
      v_chequeo_id,
      (v_item->>'punto_checklist_id')::uuid,
      (v_item->>'resultado')::resultado_checklist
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

grant execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, text)
  to authenticated, service_role;
