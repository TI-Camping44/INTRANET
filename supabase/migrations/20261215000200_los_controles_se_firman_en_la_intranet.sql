-- =====================================================================
-- Los controles de TI se completan y se firman en la Intranet
-- =====================================================================
--
-- Lo pidió Calidad el 15 de diciembre: que las evidencias de las no
-- conformidades de la auditoría interna (relevamiento de activos,
-- controles de equipos, altas de regularización, validación de la
-- matriz de accesos, auditoría de cuentas, licencias, antivirus,
-- contratos y legajos) no se impriman. Cada uno pasa a ser un REGISTRO
-- que el Responsable de TI completa desde el celular y que firman,
-- cada uno con su cuenta de Google de la empresa, las personas que
-- intervienen.
--
-- La firma es electrónica: queda quién firmó (su sesión), cuándo y con
-- qué comentario. No se dibuja una firma manuscrita.
--
-- DOS TABLAS:
--   registros_firma     El documento: qué se controló, los ítems con su
--                       resultado, la conclusión y a qué acciones de NC
--                       sirve de evidencia.
--   registro_firmantes  Quién tiene que firmarlo y cuándo lo hizo.
--
-- QUIÉN VE QUÉ:
--   Lo completa y lo manda a firmar quien edita Informática.
--   Lo ve quien ve Informática, y además cada firmante ve los registros
--   que tiene que firmar (por su correo), aunque su rol no vea el módulo.
--   Firmar va por `firmar_registro()`, SECURITY DEFINER: la persona no
--   tiene permiso de escritura sobre la tabla, solo sobre su firma.
-- =====================================================================

create table if not exists public.registros_firma (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  numero bigint generated always as identity,
  tipo text not null,
  titulo text not null,
  descripcion text,
  -- Datos de cabecera, en el orden en que se muestran: [{etiqueta, valor}].
  encabezado jsonb not null default '[]'::jsonb,
  -- Lo que se controla: [{id, seccion, texto, opciones[], valor, observacion}].
  items jsonb not null default '[]'::jsonb,
  conclusion text,
  observaciones text,
  -- Las acciones de no conformidad de las que este registro es evidencia.
  nc_accion_ids uuid[] not null default '{}',
  estado text not null default 'borrador',
  enviado_en timestamptz,
  firmado_en timestamptz,
  es_demostracion boolean not null default false,
  creado_por uuid references public.usuarios(id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint registros_firma_tipo_check check (tipo in (
    'relevamiento_activos', 'control_equipo', 'alta_regularizacion', 'validacion_matriz',
    'auditoria_cuentas', 'control_licencias', 'relevamiento_antivirus', 'acta_contratos',
    'revision_legajos', 'otro'
  )),
  constraint registros_firma_estado_check check (estado in ('borrador', 'en_firma', 'firmado', 'anulado')),
  constraint registros_firma_conclusion_check check (
    conclusion is null or conclusion in ('conforme', 'con_observaciones', 'no_conforme')
  ),
  constraint registros_firma_titulo_check check (char_length(titulo) between 5 and 200),
  constraint registros_firma_items_check check (jsonb_typeof(items) = 'array'),
  constraint registros_firma_encabezado_check check (jsonb_typeof(encabezado) = 'array'),
  -- Mandar a firmar exige la conclusión: se firma un resultado, no un borrador.
  constraint registros_firma_conclusion_al_firmar check (estado in ('borrador', 'anulado') or conclusion is not null)
);

create index if not exists registros_firma_tipo_idx on public.registros_firma (tipo, estado);

create table if not exists public.registro_firmantes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  registro_id uuid not null references public.registros_firma(id) on delete cascade,
  orden smallint not null default 1,
  rol_firma text not null,
  nombre text not null,
  correo text not null,
  firmado_en timestamptz,
  firmado_por uuid references public.usuarios(id),
  comentario text,
  avisado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint registro_firmantes_correo_check check (correo = lower(correo) and correo like '%@%'),
  constraint registro_firmantes_unico unique (registro_id, correo),
  constraint registro_firmantes_firma_completa check ((firmado_en is null) = (firmado_por is null))
);

create index if not exists registro_firmantes_correo_idx on public.registro_firmantes (correo, firmado_en);

-- ---------------------------------------------------------------------
-- El correo de la sesión. Es con lo que se reconoce al firmante: puede
-- no tener perfil cargado todavía, pero siempre entra con su cuenta.
-- ---------------------------------------------------------------------

create or replace function public.correo_de_la_sesion()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

-- ¿La persona de la sesión firma este registro? Va en una función
-- SECURITY DEFINER para que la política de `registros_firma` no consulte
-- `registro_firmantes` con RLS, y viceversa: sería una recursión.
create or replace function public.es_firmante_de(p_registro_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.registro_firmantes f
    where f.registro_id = p_registro_id
      and f.correo = public.correo_de_la_sesion()
  );
$$;

-- ---------------------------------------------------------------------
-- Lo firmado no se toca.
-- ---------------------------------------------------------------------

create or replace function public.proteger_registro_firma()
returns trigger
language plpgsql
as $$
begin
  if old.estado in ('en_firma', 'firmado') and (
       new.items is distinct from old.items
    or new.encabezado is distinct from old.encabezado
    or new.titulo is distinct from old.titulo
    or new.conclusion is distinct from old.conclusion
    or new.observaciones is distinct from old.observaciones
  ) then
    raise exception 'El registro está en firma o firmado: su contenido ya no se modifica. Retírelo de la firma para corregirlo.';
  end if;

  if old.estado = 'firmado' and new.estado not in ('firmado', 'anulado') then
    raise exception 'Un registro firmado no vuelve atrás.';
  end if;

  -- Volver a borrador solo si nadie firmó todavía.
  if old.estado = 'en_firma' and new.estado = 'borrador' and exists (
    select 1 from public.registro_firmantes f where f.registro_id = old.id and f.firmado_en is not null
  ) then
    raise exception 'Ya hay firmas registradas: el registro no puede volver a borrador.';
  end if;

  return new;
end;
$$;

drop trigger if exists registros_firma_proteccion on public.registros_firma;
create trigger registros_firma_proteccion
  before update on public.registros_firma
  for each row execute function public.proteger_registro_firma();

create or replace function public.proteger_firma_registrada()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    if old.firmado_en is not null then
      raise exception 'Una firma registrada no se borra.';
    end if;
    return old;
  end if;

  if old.firmado_en is not null and (
       new.firmado_en is distinct from old.firmado_en
    or new.firmado_por is distinct from old.firmado_por
    or new.correo is distinct from old.correo
    or new.nombre is distinct from old.nombre
    or new.rol_firma is distinct from old.rol_firma
    or new.comentario is distinct from old.comentario
  ) then
    raise exception 'Una firma registrada no se modifica.';
  end if;

  return new;
end;
$$;

drop trigger if exists registro_firmantes_proteccion on public.registro_firmantes;
create trigger registro_firmantes_proteccion
  before update or delete on public.registro_firmantes
  for each row execute function public.proteger_firma_registrada();

-- ---------------------------------------------------------------------
-- Firmar. Es la única escritura que hace el firmante, y solo sobre su fila.
-- ---------------------------------------------------------------------

create or replace function public.firmar_registro(p_registro_id uuid, p_comentario text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_correo text := public.correo_de_la_sesion();
  v_estado text;
  v_firmante uuid;
  v_faltan integer;
begin
  if auth.uid() is null or v_correo = '' then
    raise exception 'Inicie sesión con su cuenta de la empresa para firmar.';
  end if;

  select estado into v_estado from public.registros_firma where id = p_registro_id;
  if not found then
    raise exception 'El registro no existe.';
  end if;
  if v_estado <> 'en_firma' then
    raise exception 'Este registro no está esperando firmas.';
  end if;

  select id into v_firmante
  from public.registro_firmantes
  where registro_id = p_registro_id and correo = v_correo and firmado_en is null;
  if v_firmante is null then
    raise exception 'No tiene una firma pendiente en este registro.';
  end if;

  update public.registro_firmantes
     set firmado_en = now(),
         firmado_por = auth.uid(),
         comentario = nullif(trim(coalesce(p_comentario, '')), '')
   where id = v_firmante;

  select count(*) into v_faltan
  from public.registro_firmantes
  where registro_id = p_registro_id and firmado_en is null;

  if v_faltan = 0 then
    update public.registros_firma
       set estado = 'firmado', firmado_en = now()
     where id = p_registro_id;
  end if;

  return jsonb_build_object('completo', v_faltan = 0, 'faltan', v_faltan);
end;
$$;

revoke all on function public.firmar_registro(uuid, text) from public, anon;
grant execute on function public.firmar_registro(uuid, text) to authenticated;
revoke all on function public.es_firmante_de(uuid) from public, anon;
grant execute on function public.es_firmante_de(uuid) to authenticated;
revoke all on function public.correo_de_la_sesion() from public, anon;
grant execute on function public.correo_de_la_sesion() to authenticated;

-- ---------------------------------------------------------------------
-- Actualización y bitácora: quién completó, quién mandó a firmar y
-- quién firmó es lo que va a preguntar la auditoría.
-- ---------------------------------------------------------------------

drop trigger if exists registros_firma_actualizacion on public.registros_firma;
create trigger registros_firma_actualizacion
  before update on public.registros_firma
  for each row execute function public.marcar_actualizacion();

drop trigger if exists registro_firmantes_actualizacion on public.registro_firmantes;
create trigger registro_firmantes_actualizacion
  before update on public.registro_firmantes
  for each row execute function public.marcar_actualizacion();

drop trigger if exists bitacora_registros_firma on public.registros_firma;
create trigger bitacora_registros_firma
  after insert or update or delete on public.registros_firma
  for each row execute function public.registrar_bitacora();

drop trigger if exists bitacora_registro_firmantes on public.registro_firmantes;
create trigger bitacora_registro_firmantes
  after insert or update or delete on public.registro_firmantes
  for each row execute function public.registrar_bitacora();

-- ---------------------------------------------------------------------
-- RLS y grant (fuera del bucle de `..._politicas_rls.sql`).
-- ---------------------------------------------------------------------

alter table public.registros_firma enable row level security;
alter table public.registro_firmantes enable row level security;

revoke all on public.registros_firma from anon;
revoke all on public.registro_firmantes from anon;
grant select, insert, update, delete on public.registros_firma to authenticated;
grant select, insert, update, delete on public.registro_firmantes to authenticated;

drop policy if exists registros_firma_lectura on public.registros_firma;
create policy registros_firma_lectura on public.registros_firma
  for select to authenticated
  using (
    public.misma_empresa(empresa_id)
    and (public.puede_ver('informatica') or public.es_firmante_de(id))
  );

drop policy if exists registros_firma_gestion on public.registros_firma;
create policy registros_firma_gestion on public.registros_firma
  for all to authenticated
  using (public.misma_empresa(empresa_id) and public.puede_editar('informatica'))
  with check (public.misma_empresa(empresa_id) and public.puede_editar('informatica'));

drop policy if exists registro_firmantes_lectura on public.registro_firmantes;
create policy registro_firmantes_lectura on public.registro_firmantes
  for select to authenticated
  using (
    public.misma_empresa(empresa_id)
    and (public.puede_ver('informatica') or public.es_firmante_de(registro_id))
  );

drop policy if exists registro_firmantes_gestion on public.registro_firmantes;
create policy registro_firmantes_gestion on public.registro_firmantes
  for all to authenticated
  using (public.misma_empresa(empresa_id) and public.puede_editar('informatica'))
  with check (public.misma_empresa(empresa_id) and public.puede_editar('informatica'));
