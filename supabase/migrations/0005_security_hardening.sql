-- Security hardening ahead of deployment to a hosted Supabase project.
--
-- Two classes of finding the Supabase security advisor raises on production
-- projects are addressed here:
--
--  1. `security definer` functions without a pinned `search_path`. Such a
--     function resolves unqualified names using the *caller's* search_path,
--     so a caller who can create objects in a schema earlier on that path can
--     shadow a table or type the function references and have the function
--     execute it with the definer's privileges. Pinning
--     `search_path = public, pg_temp` closes that.
--
--  2. `usuarios_publicos` is a view over `auth.users`. Without
--     `security_invoker = on` it runs with the privileges of its owner
--     (postgres), which is what makes an unqualified view over an internal
--     schema a privilege-escalation surface. Marking it `security_invoker`
--     makes it run as the querying role instead, and the explicit grant is
--     what keeps it readable — the exposure is now a deliberate, visible
--     decision in code rather than a side effect of view ownership.
--
-- The function bodies are otherwise re-stated verbatim from
-- 0003_functions.sql, with one behavioural addition noted inline
-- (`crear_chequeo` now rejects an empty `p_items`).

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

  -- A chequeo with zero checklist items is not a chequeo: it would record a
  -- wash that was never actually inspected, and no falla could ever be
  -- attached to it. Mirrors the p_lavadores guard above.
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe evaluar al menos un punto del checklist';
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
set search_path = public, pg_temp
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

-- `create or replace function` does not preserve grants across a signature
-- change, and re-stating them is harmless, so re-grant explicitly.
grant execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb)
  to authenticated, service_role;
grant execute on function registrar_uso_producto(uuid, uuid, numeric)
  to authenticated, service_role;

-- Run the view as the querying role rather than as its owner.
alter view usuarios_publicos set (security_invoker = on);

-- `security_invoker = on` moves the underlying auth.users read from the view
-- owner (postgres, which can read all of auth.users) to the querying role. By
-- default neither `authenticated` nor `service_role` has any privilege on
-- auth.users, so without the grant below this view would simply start raising
-- "permission denied for table users" for every caller — which would take the
-- lavadores picker, and with it the whole chequeo flow, down.
--
-- The grant is therefore column-level and covers exactly the two columns the
-- view already exposes. That is the point of the change: read access to
-- auth.users stops being an implicit consequence of who happens to own the
-- view and becomes an explicit, minimal, auditable grant of (id, email).
grant select (id, email) on auth.users to authenticated, service_role;
grant select on usuarios_publicos to authenticated, service_role;
