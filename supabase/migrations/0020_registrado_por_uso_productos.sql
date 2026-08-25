-- supabase/migrations/0020_registrado_por_uso_productos.sql

-- Give perfiles a human-readable identity, populated by the existing
-- signup trigger — NOT by re-exposing auth.users (see
-- 0010_drop_usuarios_publicos.sql for why that's unsafe). perfiles is
-- already readable by any authenticated caller (0011_perfiles_master.sql),
-- so no new RLS/grant is needed for this column.
alter table perfiles add column email text;

update perfiles p
set email = u.email
from auth.users u
where p.id = u.id and p.email is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.perfiles (id, es_master, email)
  values (new.id, false, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

-- Track who registered each product usage. References perfiles(id), not
-- auth.users(id) directly, so PostgREST can embed the display name in one
-- query — perfiles.id already has a guaranteed 1:1 relationship with
-- auth.users.id via the trigger above.
alter table uso_productos add column registrado_por uuid references perfiles(id);

create or replace function registrar_uso_producto(
  p_chequeo_id uuid,
  p_producto_id uuid,
  p_cantidad numeric,
  p_registrado_por uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a cero';
  end if;

  insert into uso_productos (chequeo_id, producto_id, cantidad, registrado_por)
  values (p_chequeo_id, p_producto_id, p_cantidad, p_registrado_por);

  update productos
  set stock_actual = stock_actual - p_cantidad
  where id = p_producto_id;
end;
$$;

grant execute on function registrar_uso_producto(uuid, uuid, numeric, uuid) to authenticated, service_role;
revoke execute on function registrar_uso_producto(uuid, uuid, numeric, uuid) from public;
revoke execute on function registrar_uso_producto(uuid, uuid, numeric, uuid) from anon;

-- Superseded 3-arg overload: the app will only ever call the 4-arg
-- version from here on, so close off the old one the same way
-- iniciar_chequeo/completar_checklist_chequeo superseded crear_chequeo.
revoke execute on function registrar_uso_producto(uuid, uuid, numeric) from authenticated;
