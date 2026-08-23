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
--  2. `usuarios_publicos`, a view over `auth.users`, had an implicit grant to
--     `authenticated` only. The grant is now explicit and names both roles
--     that read it. See the long note at the bottom for why this migration
--     deliberately does NOT mark the view `security_invoker = on`.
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

-- Make the view's exposure explicit: name both roles that actually read it
-- (`authenticated` for the app via PostgREST, `service_role` for the
-- integration suite and any server-side admin path) instead of relying on the
-- single implicit grant it had before.
grant select on usuarios_publicos to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- NOT DONE HERE, DELIBERATELY: `alter view usuarios_publicos set
-- (security_invoker = on)`.
--
-- The whole-branch review called for marking this view `security_invoker`, on
-- the assumption that doing so changes only its security posture and not its
-- behaviour. Verified against the local stack: that assumption does not hold
-- on this schema, and applying it silently breaks the app.
--
--   * auth.users has RLS ENABLED with ZERO policies
--     (pg_class.relrowsecurity = true, no rows in pg_policy).
--   * `authenticated` does not have BYPASSRLS; `postgres` and `service_role`
--     do.
--
-- So with security_invoker = on, the view returns rows for `service_role` and
-- ZERO ROWS - no error, just silence - for `authenticated`. That empties
-- LavadoresPicker, and because the chequeo flow is gated on
-- `lavadores.length > 0`, the entire flow locks shut. It would also pass the
-- whole test suite unnoticed, because the integration tests connect as
-- `service_role` and therefore bypass RLS.
--
-- The two ways to keep security_invoker working would be to grant BYPASSRLS to
-- `authenticated` (unacceptable) or to add an RLS policy to auth.users
-- (writing migrations against Supabase's managed auth schema, which Supabase
-- advises against and which a platform upgrade may clobber). Neither is a
-- trade worth making for a posture change on a view whose exposure - the id
-- and email of app users, to logged-in app users - is a deliberate design
-- decision already.
--
-- The durable fix is the standard Supabase pattern: stop exposing auth.users
-- at all, replacing this view with a `public.perfiles` table populated by a
-- trigger on auth.users and protected by its own RLS policy. That is a data
-- model change with a backfill, out of scope for a hardening migration, and
-- is parked as a follow-up for the deployment task.
-- ---------------------------------------------------------------------------
