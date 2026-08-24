-- supabase/migrations/0019_entradas_productos.sql

create table entradas_productos (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references productos(id),
  cantidad numeric not null check (cantidad > 0),
  registrado_por uuid not null references auth.users(id),
  notas text,
  fecha timestamptz not null default now()
);

alter table entradas_productos enable row level security;

create policy "authenticated_full_access" on entradas_productos
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

grant select, insert, update, delete on entradas_productos to authenticated, service_role;

create or replace function registrar_entrada_producto(
  p_producto_id uuid,
  p_cantidad numeric,
  p_registrado_por uuid,
  p_notas text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a cero';
  end if;

  insert into entradas_productos (producto_id, cantidad, registrado_por, notas)
  values (p_producto_id, p_cantidad, p_registrado_por, p_notas);

  update productos
  set stock_actual = stock_actual + p_cantidad
  where id = p_producto_id;
end;
$$;

grant execute on function registrar_entrada_producto(uuid, numeric, uuid, text) to authenticated, service_role;

revoke execute on function registrar_entrada_producto(uuid, numeric, uuid, text) from public;
revoke execute on function registrar_entrada_producto(uuid, numeric, uuid, text) from anon;
