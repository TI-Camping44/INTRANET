-- Altas automáticas desde el automático de notas de TI (Apps Script).
--
-- Lo pidió el Responsable de TI el 17 de diciembre, antes de salir de
-- vacaciones: que un ingreso quede completo sin que nadie lo cubra.
-- El automático (y su formulario de autogestión para Capital Humano)
-- toma el puesto de la matriz de accesos, crea el correo y el usuario
-- de Odoo, y registra el movimiento acá, en Informática → Altas y bajas,
-- con los pasos que hizo marcados como hechos.
--
-- 1. notas_matriz(): los puestos activos con su fila de la matriz, para
--    el selector del formulario y para armar el alta.
-- 2. notas_registrar_movimiento(): da de alta el movimiento y sus pasos.
-- 3. crear_perfil_usuario(): en el primer ingreso con Google, el perfil
--    nace con el rol que la matriz da al puesto del último alta de esa
--    persona, y el paso «Intranet» del movimiento queda hecho. El perfil
--    NO se puede precargar (usuarios.id es clave foránea de auth.users),
--    por eso el rol se aplica en el disparador del primer ingreso.
--
-- Las dos funciones nuevas siguen el patrón de notas_persona(): las
-- llama el Apps Script con la clave publicable y el token de notas.

create or replace function public.notas_matriz(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'extensions'
as $function$
declare v jsonb;
begin
  if not public._notas_token_ok(p_token) then raise exception 'no autorizado'; end if;
  select coalesce(jsonb_agg(x order by x.nombre), '[]'::jsonb) into v from (
    select p.id as puesto_id, p.nombre, p.area,
           e.nombre as empresa,
           a.estado, a.google_workspace, a.intranet_rol, a.odoo_empresas,
           a.odoo_ventas, a.odoo_inventario, a.odoo_compras, a.odoo_contabilidad,
           a.odoo_empleados, a.odoo_nomina, a.odoo_flota, a.odoo_reparaciones,
           a.otros_accesos
      from puestos p
      join accesos_por_puesto a on a.puesto_id = p.id
      left join empresas e on e.id = p.empresa_del_puesto_id
     where p.activo
  ) x;
  return v;
end $function$;

revoke all on function public.notas_matriz(text) from public;
grant execute on function public.notas_matriz(text) to anon, authenticated;

create or replace function public.notas_registrar_movimiento(p_token text, p_mov jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_empresa uuid := '11111111-1111-4111-8111-111111111111';
  v_ti uuid;
  v_paso jsonb;
  v_orden int := 0;
begin
  if not public._notas_token_ok(p_token) then raise exception 'no autorizado'; end if;
  select id into v_ti from usuarios where correo = 'facundocolman@camping44.com.py';

  insert into movimientos_accesos_ti (
    empresa_id, tipo, persona_nombre, persona_correo, puesto_id,
    empresa_de_la_persona_id, fecha_efectiva, origen, observaciones, creado_por)
  values (
    v_empresa,
    p_mov ->> 'tipo',
    p_mov ->> 'persona_nombre',
    nullif(lower(trim(p_mov ->> 'persona_correo')), ''),
    nullif(p_mov ->> 'puesto_id', '')::uuid,
    case when p_mov ->> 'empresa' = 'VIT'
         then '22222222-2222-4222-8222-222222222222'::uuid
         else '11111111-1111-4111-8111-111111111111'::uuid end,
    coalesce(nullif(p_mov ->> 'fecha_efectiva', '')::date, current_date),
    p_mov ->> 'origen',
    p_mov ->> 'observaciones',
    v_ti)
  returning id into v_id;

  for v_paso in select * from jsonb_array_elements(coalesce(p_mov -> 'pasos', '[]'::jsonb)) loop
    v_orden := v_orden + 1;
    insert into movimiento_accesos_pasos (
      empresa_id, movimiento_id, orden, sistema, descripcion, estado, observacion,
      resuelto_en, resuelto_por)
    values (
      v_empresa, v_id, v_orden,
      v_paso ->> 'sistema', v_paso ->> 'descripcion', v_paso ->> 'estado',
      nullif(v_paso ->> 'observacion', ''),
      case when v_paso ->> 'estado' <> 'pendiente' then now() end,
      case when v_paso ->> 'estado' <> 'pendiente' then v_ti end);
  end loop;

  return v_id;
end $function$;

revoke all on function public.notas_registrar_movimiento(text, jsonb) from public;
grant execute on function public.notas_registrar_movimiento(text, jsonb) to anon, authenticated;

-- El primer ingreso toma el rol de la matriz. Es la misma función de
-- antes con dos agregados, cada uno en su propio bloque de excepción:
-- corre dentro de la transacción que crea la sesión, y un rol que no se
-- pudo leer no puede dejar a nadie afuera.
create or replace function public.crear_perfil_usuario()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_empresa_id uuid;
  v_nombre text;
  v_correo text;
  v_ficha public.personas_nomina%rowtype;
  v_puesto_id uuid;
  v_mov_id uuid;
  v_mov_puesto uuid;
  v_rol public.rol_usuario;
begin
  if new.email is null
     or lower(split_part(new.email, '@', 2))
        not in ('camping44.com.py', 'vitalica.com.py') then
    raise exception 'Dominio de correo no autorizado: %', coalesce(new.email, '(sin correo)')
      using errcode = '42501';
  end if;

  v_correo := lower(new.email);

  select id into v_empresa_id
    from public.empresas
   where activa
   order by creado_en
   limit 1;

  if v_empresa_id is null then
    raise exception 'No hay ninguna empresa registrada. Ejecute el seed inicial.';
  end if;

  select * into v_ficha
    from public.personas_nomina
   where empresa_id = v_empresa_id
     and correo = v_correo
     and activo
   limit 1;

  v_nombre := coalesce(
    nullif(v_ficha.nombre_completo, ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    split_part(new.email, '@', 1)
  );

  -- EL AJUSTE A MANO MANDA.
  if v_ficha.puesto_manual_fijado then
    v_puesto_id := v_ficha.puesto_manual_id;
  elsif v_ficha.puesto_nombre is not null then
    select p.id into v_puesto_id
      from public.puestos p
     where p.empresa_id = v_empresa_id
       and lower(public.unaccent(p.nombre)) = lower(public.unaccent(v_ficha.puesto_nombre))
     limit 1;
  end if;

  -- El último alta registrada para este correo: de ahí salen el puesto
  -- (si el padrón todavía no lo tiene) y el rol de la matriz.
  begin
    select m.id, m.puesto_id into v_mov_id, v_mov_puesto
      from public.movimientos_accesos_ti m
     where m.tipo = 'alta'
       and m.persona_correo = v_correo
       and m.creado_en > now() - interval '120 days'
     order by m.creado_en desc
     limit 1;
    v_puesto_id := coalesce(v_puesto_id, v_mov_puesto);
    select a.intranet_rol into v_rol
      from public.accesos_por_puesto a
     where a.puesto_id = coalesce(v_mov_puesto, v_puesto_id);
  exception when others then
    v_rol := null;
  end;

  insert into public.usuarios (
    id, empresa_id, correo, nombre_completo, rol, url_avatar,
    puesto_id, telefono, fecha_ingreso
  )
  values (
    new.id,
    v_empresa_id,
    v_correo,
    v_nombre,
    coalesce(v_rol, 'colaborador'),
    new.raw_user_meta_data ->> 'avatar_url',
    v_puesto_id,
    nullif(v_ficha.telefono, ''),
    v_ficha.fecha_ingreso
  )
  on conflict (id) do update
    set nombre_completo = excluded.nombre_completo,
        url_avatar = coalesce(excluded.url_avatar, public.usuarios.url_avatar),
        puesto_id = coalesce(public.usuarios.puesto_id, excluded.puesto_id),
        telefono = coalesce(public.usuarios.telefono, excluded.telefono),
        fecha_ingreso = coalesce(public.usuarios.fecha_ingreso, excluded.fecha_ingreso),
        ultimo_ingreso = now();

  if v_ficha.id is not null then
    update public.personas_nomina
       set usuario_id = new.id
     where id = v_ficha.id;
  end if;

  -- El paso «Intranet» del alta queda hecho con el primer ingreso.
  if v_mov_id is not null then
    begin
      update public.movimiento_accesos_pasos
         set estado = 'hecho',
             observacion = 'Primer ingreso con Google el ' || to_char(now() at time zone 'America/Asuncion', 'DD/MM/YYYY')
                           || ', con rol «' || coalesce(v_rol::text, 'colaborador') || '» según la matriz.',
             resuelto_en = now()
       where movimiento_id = v_mov_id
         and sistema = 'Intranet'
         and estado = 'pendiente';
    exception when others then
      null;
    end;
  end if;

  return new;
end;
$function$;
