-- supabase/migrations/0021_fallas_chequeo_id.sql

-- A falla is not always visible while the checklist is being filled in: a
-- client sends photos a day or three later, or the damage simply goes
-- unnoticed at the counter and shows up a while afterwards. Until now the
-- only way a falla could be attributed to the lavadores of a service was
-- through `chequeo_item_id` — i.e. only at checklist time, and only by
-- marking one of the 14 points "Corregir". A falla found afterwards had
-- nowhere to attach, so it never reached "Ranking de fallas por lavador".
--
-- `chequeo_id` gives a falla a direct link to the service, independent of
-- the checklist. The 14 points stay exactly as they were filled in that
-- day — this column adds attribution, it does not rewrite history.
alter table fallas add column chequeo_id uuid references chequeos(id);

create index fallas_chequeo_id_idx on fallas (chequeo_id);

-- Backfill: every existing checklist-born falla already implies a chequeo
-- through its chequeo_item. Filling it in here means the ranking query can
-- read `chequeo_id` alone instead of fanning out fallas → chequeo_items →
-- chequeo_lavadores, which is also what removed that query's PostgREST
-- URL-length ceiling (see the note in app/reportes/page.tsx).
update fallas f
set chequeo_id = ci.chequeo_id
from chequeo_items ci
where f.chequeo_item_id = ci.id and f.chequeo_id is null;

-- Keep the invariant going forward: every falla the checklist creates
-- carries both links. Identical to 0018's version except for the two new
-- columns in the insert.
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
      insert into fallas (chequeo_item_id, chequeo_id, vehiculo_id, descripcion, reportado_por, estado)
      values (v_item_id, p_chequeo_id, v_vehiculo_id, v_descripcion_falla, p_registrado_por, 'abierta');
    end if;
  end loop;
end;
$$;

-- `create or replace` on an unchanged signature preserves the existing
-- grants/revokes from 0018, but re-stating them costs nothing and keeps
-- this migration readable on its own.
grant execute on function completar_checklist_chequeo(uuid, uuid, jsonb) to authenticated, service_role;
revoke execute on function completar_checklist_chequeo(uuid, uuid, jsonb) from public;
revoke execute on function completar_checklist_chequeo(uuid, uuid, jsonb) from anon;

-- Photos can now be removed (a photo uploaded to the wrong falla). The
-- bucket only had select+insert policies from 0001_init_schema.sql, so a
-- delete would have failed silently at the storage layer while the
-- falla_fotos row disappeared — leaving an orphan object behind.
create policy "authenticated_delete_falla_fotos" on storage.objects
  for delete using (bucket_id = 'falla-fotos' and auth.role() = 'authenticated');
