-- =====================================================================
-- Consulta con IA en la Intranet
-- =====================================================================
--
-- Lo pidió el Responsable de TI el 17 de diciembre: llevar a la Intranet
-- la «Consulta con IA» del Histórico Hansa, con TODO lo que hay en la
-- base —Calidad, Informática, Personas, Infraestructura, Proveedores,
-- Reclamos, Ventas, Tesorería, Comex, Flota y Hansa—.
--
-- LA REGLA QUE SOSTIENE TODO: la IA lee con la sesión de quien pregunta.
-- Las cuatro funciones de lectura de este archivo son SECURITY INVOKER,
-- así que corren como `authenticated` con el `auth.uid()` de la persona
-- y RLS se aplica igual que en cualquier pantalla. Si la base no le
-- devuelve una fila, la IA no la ve. No hay clave de servicio en ningún
-- paso: la función de Supabase `intranet-ia` llama a la base con el JWT
-- de la persona.
--
-- NO HAY SQL LIBRE. La IA arma la consulta con piezas que se validan:
--   - la tabla tiene que estar en `ia_tablas` (lista blanca),
--   - cada columna tiene que existir, ser legible para la persona y no
--     estar entre las ocultas,
--   - los valores van siempre como literales (`format('%L')`) y los
--     nombres como identificadores (`format('%I')`).
--
-- COLUMNAS QUE NUNCA SE MUESTRAN, aunque RLS las deje leer: cédula,
-- fecha de nacimiento, cuentas bancarias, secretos, contenido de
-- archivos y el HTML de los correos. `usuarios` lo lee todo el sistema
-- para mostrar nombres, y ahí está la fecha de nacimiento: una pantalla
-- no la muestra, la IA tampoco.
--
-- TABLAS:
--   ia_tablas           Qué puede leer la IA y cómo se describe cada cosa.
--   ia_conversaciones   El historial de cada persona (solo lo ve ella).
--   ia_consultas        Registro de uso: pregunta, búsquedas y tokens.
--                       Lo lee el Administrador SGC. Sostiene el tope diario.
-- =====================================================================

-- ─────────────────────────────────────────────────────────────────────
-- 1. Lista blanca y descripción de cada tabla
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.ia_tablas (
  tabla text primary key,
  modulo text not null,
  descripcion text not null,
  -- Ruta de la ficha en la Intranet, con {columna} donde va el valor.
  enlace text,
  -- Columnas de texto en las que busca `ia_buscar()`. Vacío: no se busca.
  columnas_busqueda text[] not null default '{}',
  -- Columnas que esta tabla no muestra, además de las globales.
  columnas_ocultas text[] not null default '{}',
  orden integer not null default 100,
  activa boolean not null default true,
  constraint ia_tablas_nombre_calificado check (tabla ~ '^[a-z_]+\.[a-z_0-9]+$')
);

comment on table public.ia_tablas is
  'Lista blanca de la Consulta con IA: qué tablas puede leer y cómo se describen. La lectura igual pasa por RLS.';

alter table public.ia_tablas enable row level security;
drop policy if exists ia_tablas_lectura on public.ia_tablas;
create policy ia_tablas_lectura on public.ia_tablas for select to authenticated using (true);
drop policy if exists ia_tablas_administracion on public.ia_tablas;
create policy ia_tablas_administracion on public.ia_tablas for all to authenticated
  using (public.es_admin_sgc()) with check (public.es_admin_sgc());
grant select, insert, update, delete on public.ia_tablas to authenticated;

-- Columnas que no se muestran en ninguna tabla.
create or replace function public.ia_columnas_ocultas_globales()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'busqueda', 'cedula', 'documento', 'fecha_nacimiento', 'url_avatar',
    'contenido', 'html', 'datos_crudos', 'hash_secreto', 'token_sha256',
    'cuenta_iban', 'swift_bic', 'swift_mt103', 'numero_cuenta', 'cuenta_bancaria',
    'ip', 'agente', 'ruta', 'bucket', 'pdf_url', 'ruta_archivo'
  ]::text[]
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 2. Piezas de validación
-- ─────────────────────────────────────────────────────────────────────

-- La tabla tiene que estar en la lista blanca. Devuelve la relación.
create or replace function public.ia_relacion(p_tabla text)
returns regclass language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_tabla is null or not exists (select 1 from public.ia_tablas t where t.tabla = p_tabla and t.activa) then
    raise exception 'La tabla «%» no está disponible para la consulta con IA. Use una del catálogo.', p_tabla;
  end if;
  if not pg_catalog.has_table_privilege(p_tabla, 'SELECT') then
    raise exception 'No tiene permiso para leer «%».', p_tabla;
  end if;
  return p_tabla::regclass;
end $$;

-- Columnas que la persona puede leer de esa tabla, sin las ocultas.
create or replace function public.ia_columnas_permitidas(p_tabla text)
returns text[] language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(a.attname::text order by a.attnum), '{}')
  from pg_catalog.pg_attribute a
  join public.ia_tablas t on t.tabla = p_tabla
  where a.attrelid = p_tabla::regclass
    and a.attnum > 0 and not a.attisdropped
    and pg_catalog.format_type(a.atttypid, a.atttypmod) <> 'tsvector'
    and not (a.attname::text = any (public.ia_columnas_ocultas_globales() || t.columnas_ocultas))
    and pg_catalog.has_column_privilege(a.attrelid, a.attnum, 'SELECT')
$$;

-- Arma el WHERE a partir de filtros [{columna, operador, valor}].
-- Operadores: =, !=, >, >=, <, <=, contiene, no_contiene, empieza, en,
-- es_nulo, no_es_nulo. «contiene» compara sin tildes ni mayúsculas.
create or replace function public.ia_armar_condicion(p_tabla text, p_filtros jsonb)
returns text language plpgsql stable security invoker set search_path = '' as $$
declare
  v_cols text[] := public.ia_columnas_permitidas(p_tabla);
  v_partes text[] := '{}';
  f jsonb;
  c text;
  op text;
  v text;
  lista text[];
begin
  if p_filtros is null or jsonb_typeof(p_filtros) <> 'array' then
    return 'true';
  end if;
  for f in select * from jsonb_array_elements(p_filtros) loop
    c := f->>'columna';
    op := lower(coalesce(nullif(trim(f->>'operador'), ''), '='));
    v := case when jsonb_typeof(f->'valor') in ('string', 'number', 'boolean') then f->>'valor' else null end;
    if c is null or not (c = any (v_cols)) then
      raise exception 'La columna «%» no existe en «%» o no está disponible.', c, p_tabla;
    end if;
    if op in ('=', '!=', '<>', '>', '>=', '<', '<=', 'contiene', 'no_contiene', 'empieza') and v is null then
      raise exception 'El filtro sobre «%» necesita un valor.', c;
    end if;
    v_partes := v_partes || case op
      when '=' then format('%I = %L', c, v)
      when '!=' then format('%I is distinct from %L', c, v)
      when '<>' then format('%I is distinct from %L', c, v)
      when '>' then format('%I > %L', c, v)
      when '>=' then format('%I >= %L', c, v)
      when '<' then format('%I < %L', c, v)
      when '<=' then format('%I <= %L', c, v)
      when 'contiene' then format('public.unaccent(lower(%I::text)) like public.unaccent(lower(%L))', c, '%' || v || '%')
      when 'no_contiene' then format('coalesce(public.unaccent(lower(%I::text)) not like public.unaccent(lower(%L)), true)', c, '%' || v || '%')
      when 'empieza' then format('public.unaccent(lower(%I::text)) like public.unaccent(lower(%L))', c, v || '%')
      when 'es_nulo' then format('%I is null', c)
      when 'no_es_nulo' then format('%I is not null', c)
      when 'en' then (
        select format('%I::text = any (%L::text[])', c, coalesce(array_agg(x), '{}'))
        from jsonb_array_elements_text(case when jsonb_typeof(f->'valor') = 'array' then f->'valor' else '[]'::jsonb end) x
      )
      else null
    end;
    if v_partes[cardinality(v_partes)] is null then
      raise exception 'Operador «%» no reconocido. Use =, !=, >, >=, <, <=, contiene, no_contiene, empieza, en, es_nulo o no_es_nulo.', op;
    end if;
  end loop;
  return coalesce(nullif(array_to_string(v_partes, ' and '), ''), 'true');
end $$;

-- ─────────────────────────────────────────────────────────────────────
-- 3. Las cuatro lecturas (todas con los permisos de quien pregunta)
-- ─────────────────────────────────────────────────────────────────────

-- Catálogo: las tablas de la lista blanca en las que la persona ve al
-- menos una fila, con sus columnas. Una tabla vacía o que RLS le oculta
-- entera no se ofrece: la IA no tiene por qué saber que existe.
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
      execute format('select exists (select 1 from %s)', r.tabla::regclass) into v_ve;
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

-- Filas de una tabla, con filtros, orden y paginado. Devuelve el total.
create or replace function public.ia_consultar(
  p_tabla text,
  p_columnas text[] default null,
  p_filtros jsonb default null,
  p_orden jsonb default null,
  p_limite integer default 50,
  p_desde integer default 0
)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_rel regclass := public.ia_relacion(p_tabla);
  v_cols text[] := public.ia_columnas_permitidas(p_tabla);
  v_sel text[];
  v_where text;
  v_orden text := '';
  v_total bigint;
  v_filas jsonb;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_desde integer := greatest(coalesce(p_desde, 0), 0);
  c text;
  o jsonb;
begin
  if p_columnas is null or cardinality(p_columnas) = 0 then
    v_sel := v_cols;
  else
    foreach c in array p_columnas loop
      if not (c = any (v_cols)) then
        raise exception 'La columna «%» no existe en «%» o no está disponible.', c, p_tabla;
      end if;
    end loop;
    v_sel := p_columnas;
  end if;
  v_where := public.ia_armar_condicion(p_tabla, p_filtros);
  if p_orden is not null and jsonb_typeof(p_orden) = 'array' then
    for o in select * from jsonb_array_elements(p_orden) loop
      c := o->>'columna';
      if c is null or not (c = any (v_cols)) then
        raise exception 'No se puede ordenar por «%» en «%».', c, p_tabla;
      end if;
      v_orden := v_orden || case when v_orden = '' then ' order by ' else ', ' end
        || format('%I', c)
        || case when coalesce((o->>'descendente')::boolean, false) then ' desc nulls last' else ' asc nulls last' end;
    end loop;
  end if;
  execute format('select count(*) from %s where %s', v_rel, v_where) into v_total;
  execute format(
    'select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select %s from %s where %s%s limit %s offset %s) x',
    (select string_agg(format('%I', s), ', ') from unnest(v_sel) s),
    v_rel, v_where, v_orden, v_limite, v_desde
  ) into v_filas;
  return jsonb_build_object('tabla', p_tabla, 'total', v_total, 'desde', v_desde, 'filas', v_filas);
end $$;

-- Totales agrupados: cuántos, cuánto suman, promedio, mínimo, máximo.
-- p_agrupar: columnas, o «columna:mes» / «columna:anio» / «columna:dia».
-- p_medidas: [{funcion: contar|contar_distintos|sumar|promedio|minimo|maximo, columna}].
create or replace function public.ia_resumir(
  p_tabla text,
  p_agrupar text[] default null,
  p_medidas jsonb default null,
  p_filtros jsonb default null,
  p_limite integer default 100
)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_rel regclass := public.ia_relacion(p_tabla);
  v_cols text[] := public.ia_columnas_permitidas(p_tabla);
  v_where text := public.ia_armar_condicion(p_tabla, p_filtros);
  v_grupos text[] := '{}';
  v_alias text[] := '{}';
  v_medidas text[] := '{}';
  v_por_fecha boolean := false;
  v_limite integer := least(greatest(coalesce(p_limite, 100), 1), 500);
  v_filas jsonb;
  g text;
  c text;
  parte text;
  m jsonb;
  fn text;
begin
  foreach g in array coalesce(p_agrupar, '{}'::text[]) loop
    c := split_part(g, ':', 1);
    parte := split_part(g, ':', 2);
    if not (c = any (v_cols)) then
      raise exception 'No se puede agrupar por «%» en «%».', c, p_tabla;
    end if;
    v_grupos := v_grupos || case parte
      when 'mes' then format('to_char(%I, ''YYYY-MM'')', c)
      when 'anio' then format('extract(year from %I)::integer', c)
      when 'dia' then format('(%I)::date', c)
      when '' then format('%I', c)
      else null
    end;
    if v_grupos[cardinality(v_grupos)] is null then
      raise exception 'Agrupación «%» no reconocida: use columna, columna:mes, columna:anio o columna:dia.', g;
    end if;
    if parte <> '' then v_por_fecha := true; end if;
    v_alias := v_alias || format('%s as %I', v_grupos[cardinality(v_grupos)], g);
  end loop;

  for m in select * from jsonb_array_elements(coalesce(nullif(p_medidas, 'null'::jsonb), '[{"funcion":"contar"}]'::jsonb)) loop
    fn := lower(coalesce(m->>'funcion', 'contar'));
    c := m->>'columna';
    if fn <> 'contar' and (c is null or not (c = any (v_cols))) then
      raise exception 'La medida «%» necesita una columna válida de «%».', fn, p_tabla;
    end if;
    v_medidas := v_medidas || case fn
      when 'contar' then 'count(*) as contar'
      when 'contar_distintos' then format('count(distinct %I) as %I', c, 'distintos_' || c)
      when 'sumar' then format('sum(%I) as %I', c, 'suma_' || c)
      when 'promedio' then format('round(avg(%I)::numeric, 2) as %I', c, 'promedio_' || c)
      when 'minimo' then format('min(%I) as %I', c, 'minimo_' || c)
      when 'maximo' then format('max(%I) as %I', c, 'maximo_' || c)
      else null
    end;
    if v_medidas[cardinality(v_medidas)] is null then
      raise exception 'Medida «%» no reconocida: use contar, contar_distintos, sumar, promedio, minimo o maximo.', fn;
    end if;
  end loop;

  execute format(
    'select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select %s from %s where %s %s order by %s limit %s) x',
    array_to_string(v_alias || v_medidas, ', '),
    v_rel,
    v_where,
    case when cardinality(v_grupos) > 0 then 'group by ' || array_to_string(v_grupos, ', ') else '' end,
    case
      when cardinality(v_grupos) = 0 then '1'
      when v_por_fecha then array_to_string(v_grupos, ', ')
      else (cardinality(v_grupos) + 1)::text || ' desc'
    end,
    v_limite
  ) into v_filas;
  return jsonb_build_object('tabla', p_tabla, 'filas', v_filas);
end $$;

-- Búsqueda por texto en todas las tablas que declaran columnas de
-- búsqueda. Por partes y sin tildes: «carlos lopez» encuentra
-- «LÓPEZ, Carlos Alberto». Hasta cinco filas por tabla.
create or replace function public.ia_buscar(p_texto text, p_por_tabla integer default 5)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  r record;
  v_palabras text[];
  v_cols text[];
  v_busca text[];
  v_expr text;
  v_cond text;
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
      execute format('select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select %s from %s where %s limit %s) x',
        (select string_agg(format('%I', c), ', ') from unnest(v_cols) c),
        r.tabla::regclass, v_cond, v_por) into v_filas;
    exception when others then
      v_filas := '[]'::jsonb;
    end;
    if jsonb_array_length(v_filas) > 0 then
      v_salida := v_salida || jsonb_build_object('tabla', r.tabla, 'modulo', r.modulo, 'enlace', r.enlace, 'filas', v_filas);
    end if;
  end loop;
  return v_salida;
end $$;

-- Texto de un documento de la información documentada, por tramos.
create or replace function public.ia_leer_documento(p_documento uuid, p_desde integer default 0, p_largo integer default 20000)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'documento_id', d.id,
    'codigo', d.codigo,
    'titulo', d.titulo,
    'tipo', d.tipo,
    'estado', d.estado,
    'version', coalesce(d.version_documento, d.version_actual::text),
    'enlace', '/documentos/' || d.id,
    'largo_total', length(t.texto),
    'desde', greatest(coalesce(p_desde, 0), 0),
    'texto', substr(t.texto, greatest(coalesce(p_desde, 0), 0) + 1, least(greatest(coalesce(p_largo, 20000), 1000), 40000)),
    'aviso', case when t.texto is null then 'El documento no tiene texto extraído (puede ser una imagen o un archivo sin texto).' end
  )
  from public.documentos d
  left join public.documento_texto t on t.documento_id = d.id
  where d.id = p_documento
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 4. Historial y registro de uso
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.ia_conversaciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  titulo text not null,
  mensajes jsonb not null default '[]'::jsonb,
  preguntas integer not null default 0,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ia_conversaciones_titulo_largo check (char_length(titulo) between 1 and 120)
);
comment on table public.ia_conversaciones is
  'Historial de la Consulta con IA. Cada fila es de una persona y solo la ve ella. Los adjuntos se guardan solo por nombre.';
create index if not exists ia_conversaciones_usuario_idx on public.ia_conversaciones (usuario_id, actualizado_en desc);

alter table public.ia_conversaciones enable row level security;
drop policy if exists ia_conversaciones_propias on public.ia_conversaciones;
create policy ia_conversaciones_propias on public.ia_conversaciones for select to authenticated
  using (usuario_id = auth.uid());
drop policy if exists ia_conversaciones_borrar_propias on public.ia_conversaciones;
create policy ia_conversaciones_borrar_propias on public.ia_conversaciones for delete to authenticated
  using (usuario_id = auth.uid());
-- Escribir va solo por `ia_guardar_conversacion()`: así la fila siempre
-- queda a nombre de quien está conectado.
grant select, delete on public.ia_conversaciones to authenticated;

create table if not exists public.ia_consultas (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  correo text not null,
  pregunta text not null,
  herramientas jsonb not null default '[]'::jsonb,
  tokens_entrada integer not null default 0,
  tokens_salida integer not null default 0,
  modelo text,
  error text,
  duracion_ms integer,
  creado_en timestamptz not null default now()
);
comment on table public.ia_consultas is
  'Registro de uso de la Consulta con IA: pregunta, búsquedas, tokens y errores. Sostiene el tope diario por persona.';
create index if not exists ia_consultas_usuario_idx on public.ia_consultas (usuario_id, creado_en desc);

alter table public.ia_consultas enable row level security;
drop policy if exists ia_consultas_lectura on public.ia_consultas;
create policy ia_consultas_lectura on public.ia_consultas for select to authenticated
  using (public.es_admin_sgc() or usuario_id = auth.uid());
grant select on public.ia_consultas to authenticated;

-- Guarda la conversación a nombre de quien está conectado. Si el id no
-- es suyo, crea una nueva: nunca escribe sobre la de otro.
create or replace function public.ia_guardar_conversacion(p_id uuid, p_titulo text, p_mensajes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_empresa uuid;
  v_n integer := (select count(*) from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) m where m->>'rol' = 'user');
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión iniciada.';
  end if;
  select u.empresa_id into v_empresa from public.usuarios u where u.id = auth.uid();
  if v_empresa is null then
    raise exception 'No se encontró su perfil en la Intranet.';
  end if;
  if p_id is not null then
    update public.ia_conversaciones
       set mensajes = p_mensajes, preguntas = v_n, actualizado_en = now()
     where id = p_id and usuario_id = auth.uid()
    returning id into v_id;
  end if;
  if v_id is null then
    insert into public.ia_conversaciones (empresa_id, usuario_id, titulo, mensajes, preguntas)
    values (v_empresa, auth.uid(), left(coalesce(nullif(trim(p_titulo), ''), 'Consulta'), 120), coalesce(p_mensajes, '[]'::jsonb), v_n)
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Anota una consulta en el registro de uso, a nombre de quien está conectado.
create or replace function public.ia_registrar_consulta(
  p_pregunta text, p_herramientas jsonb, p_entrada integer, p_salida integer,
  p_modelo text, p_error text, p_duracion_ms integer
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ia_consultas (empresa_id, usuario_id, correo, pregunta, herramientas, tokens_entrada, tokens_salida, modelo, error, duracion_ms)
  select u.empresa_id, u.id, u.correo, left(coalesce(p_pregunta, ''), 2000), coalesce(p_herramientas, '[]'::jsonb),
         greatest(coalesce(p_entrada, 0), 0), greatest(coalesce(p_salida, 0), 0), p_modelo, left(p_error, 1000), p_duracion_ms
  from public.usuarios u where u.id = auth.uid();
end $$;

-- Cuántas consultas hizo hoy quien está conectado (tope diario).
create or replace function public.ia_consultas_de_hoy()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.ia_consultas
  where usuario_id = auth.uid()
    and creado_en >= (date_trunc('day', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion')
$$;

revoke all on function public.ia_guardar_conversacion(uuid, text, jsonb) from public, anon;
revoke all on function public.ia_registrar_consulta(text, jsonb, integer, integer, text, text, integer) from public, anon;
revoke all on function public.ia_consultas_de_hoy() from public, anon;
revoke all on function public.ia_catalogo() from public, anon;
revoke all on function public.ia_consultar(text, text[], jsonb, jsonb, integer, integer) from public, anon;
revoke all on function public.ia_resumir(text, text[], jsonb, jsonb, integer) from public, anon;
revoke all on function public.ia_buscar(text, integer) from public, anon;
revoke all on function public.ia_leer_documento(uuid, integer, integer) from public, anon;
revoke all on function public.ia_relacion(text) from public, anon;
revoke all on function public.ia_columnas_permitidas(text) from public, anon;
revoke all on function public.ia_armar_condicion(text, jsonb) from public, anon;
grant execute on function public.ia_guardar_conversacion(uuid, text, jsonb) to authenticated;
grant execute on function public.ia_registrar_consulta(text, jsonb, integer, integer, text, text, integer) to authenticated;
grant execute on function public.ia_consultas_de_hoy() to authenticated;
grant execute on function public.ia_catalogo() to authenticated;
grant execute on function public.ia_consultar(text, text[], jsonb, jsonb, integer, integer) to authenticated;
grant execute on function public.ia_resumir(text, text[], jsonb, jsonb, integer) to authenticated;
grant execute on function public.ia_buscar(text, integer) to authenticated;
grant execute on function public.ia_leer_documento(uuid, integer, integer) to authenticated;
grant execute on function public.ia_relacion(text) to authenticated;
grant execute on function public.ia_columnas_permitidas(text) to authenticated;
grant execute on function public.ia_armar_condicion(text, jsonb) to authenticated;
