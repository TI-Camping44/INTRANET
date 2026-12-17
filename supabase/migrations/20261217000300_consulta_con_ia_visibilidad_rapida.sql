-- =====================================================================
-- Consulta con IA: el catálogo pregunta primero si el módulo se ve
-- =====================================================================
--
-- `ia_catalogo()` decide qué tablas ofrecer mirando si la persona ve al
-- menos una fila (`exists`). Con RLS eso es rápido cuando la persona ve
-- algo, pero cuando NO ve nada la base tiene que recorrer la tabla entera
-- evaluando la política fila por fila para confirmarlo: la bitácora, con
-- 16.000 filas, tardaba 11 segundos para un Responsable de proceso, y el
-- tope de las consultas de `authenticated` es de 8.
--
-- La solución es una condición de visibilidad por tabla, `visible_si`,
-- que repite la parte de la política que NO depende de la fila (el rol o
-- el permiso del módulo). Se evalúa una vez y, si da falso, la tabla ni
-- se recorre. No reemplaza a RLS: si da verdadero, el `exists` y todas
-- las lecturas siguen pasando por la política.
-- =====================================================================

alter table public.ia_tablas add column if not exists visible_si text;

comment on column public.ia_tablas.visible_si is
  'Expresión SQL sin columnas de la fila (rol o permiso del módulo). Si da falso, el catálogo no ofrece la tabla. No reemplaza a RLS.';

update public.ia_tablas set visible_si = '(public.es_admin_sgc() or public.es_auditor() or public.es_direccion()) and public.puede_ver(''bitacora'')'
 where tabla = 'public.bitacora';
update public.ia_tablas set visible_si = '(public.es_admin_sgc() or public.es_auditor() or public.es_direccion()) and public.puede_ver(''ingresos'')'
 where tabla = 'public.ingresos';
update public.ia_tablas set visible_si = 'comex.puede_ver()'
 where tabla like 'comex.%';
update public.ia_tablas set visible_si = 'tesoreria.es_habilitado()'
 where tabla = 'tesoreria.auditoria';

create or replace function public.ia_catalogo()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  r record;
  v_ve boolean;
  v_salida jsonb := '[]'::jsonb;
begin
  for r in select * from public.ia_tablas where activa order by orden, tabla loop
    if not pg_catalog.has_table_privilege(r.tabla, 'SELECT') then
      continue;
    end if;
    begin
      v_ve := true;
      if r.visible_si is not null then
        execute 'select (' || r.visible_si || ')::boolean' into v_ve;
      end if;
      if v_ve then
        execute format('select exists (select 1 from %s)', r.tabla::regclass) into v_ve;
      end if;
    exception when others then
      v_ve := false;
    end;
    if v_ve then
      v_salida := v_salida || jsonb_build_object(
        'tabla', r.tabla,
        'modulo', r.modulo,
        'descripcion', r.descripcion,
        'enlace', r.enlace,
        'columnas', array_to_string(public.ia_columnas_permitidas(r.tabla), ', ')
      );
    end if;
  end loop;
  return v_salida;
end $$;

-- La búsqueda por texto usa la misma condición antes de recorrer.
create or replace function public.ia_buscar(p_texto text, p_por_tabla integer default 5)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  r record;
  v_palabras text[];
  v_cols text[];
  v_busca text[];
  v_expr text;
  v_cond text;
  v_ve boolean;
  v_filas jsonb;
  v_salida jsonb := '[]'::jsonb;
  v_por integer := least(greatest(coalesce(p_por_tabla, 5), 1), 20);
begin
  select array_agg(w) into v_palabras
  from unnest(regexp_split_to_array(lower(public.unaccent(coalesce(p_texto, ''))), '\s+')) w
  where length(w) >= 2;
  if v_palabras is null then
    raise exception 'Escriba al menos una palabra de dos letras.';
  end if;
  for r in select * from public.ia_tablas where activa and cardinality(columnas_busqueda) > 0 order by orden, tabla loop
    if not pg_catalog.has_table_privilege(r.tabla, 'SELECT') then
      continue;
    end if;
    v_cols := public.ia_columnas_permitidas(r.tabla);
    select array_agg(c) into v_busca from unnest(r.columnas_busqueda) c where c = any (v_cols);
    if v_busca is null then
      continue;
    end if;
    v_expr := format('public.unaccent(lower(concat_ws('' '', %s)))',
      (select string_agg(format('%I::text', c), ', ') from unnest(v_busca) c));
    select string_agg(format('%s like %L', v_expr, '%' || w || '%'), ' and ') into v_cond from unnest(v_palabras) w;
    begin
      v_ve := true;
      if r.visible_si is not null then
        execute 'select (' || r.visible_si || ')::boolean' into v_ve;
      end if;
      v_filas := '[]'::jsonb;
      if v_ve then
        execute format('select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select %s from %s where %s limit %s) x',
          (select string_agg(format('%I', c), ', ') from unnest(v_cols) c),
          r.tabla::regclass, v_cond, v_por) into v_filas;
      end if;
    exception when others then
      v_filas := '[]'::jsonb;
    end;
    if jsonb_array_length(v_filas) > 0 then
      v_salida := v_salida || jsonb_build_object('tabla', r.tabla, 'modulo', r.modulo, 'enlace', r.enlace, 'filas', v_filas);
    end if;
  end loop;
  return v_salida;
end $$;
