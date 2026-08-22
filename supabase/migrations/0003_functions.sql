create or replace function crear_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_items jsonb
) returns uuid
language plpgsql
security definer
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

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por)
  returning id into v_chequeo_id;

  foreach v_lavador in array p_lavadores loop
    insert into chequeo_lavadores (chequeo_id, usuario_id)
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

create or replace function registrar_uso_producto(
  p_chequeo_id uuid,
  p_producto_id uuid,
  p_cantidad numeric
) returns void
language plpgsql
security definer
as $$
begin
  if p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a cero';
  end if;

  insert into uso_productos (chequeo_id, producto_id, cantidad)
  values (p_chequeo_id, p_producto_id, p_cantidad);

  update productos
  set stock_actual = stock_actual - p_cantidad
  where id = p_producto_id;
end;
$$;
