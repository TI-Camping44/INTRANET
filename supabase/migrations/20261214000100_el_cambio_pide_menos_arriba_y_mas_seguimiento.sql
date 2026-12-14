-- El cambio pide menos arriba y más seguimiento abajo.
--
-- Ajustes que pidió Calidad el 14 de diciembre sobre el alta de
-- Planificación y Gestión de Cambios. Son seis, y el denominador común
-- es el mismo: lo que se preguntaba de más al registrar sale, y lo que
-- faltaba para poder cerrar el cambio entra.
--
-- SE PUDO HACER LIMPIO PORQUE NO HAY UN SOLO CAMBIO CARGADO. Se verificó
-- antes de escribir esto: `select count(*) from cambios` da 0. Por eso
-- las columnas que dejan de pedirse pasan a admitir nulo sin tener que
-- rellenar nada, y las nuevas entran como `not null` sin default. Con
-- registros cargados ninguna de las dos cosas se podría hacer así.
--
-- LAS COLUMNAS QUE SALEN NO SE BORRAN. Quedan en la tabla, vacías y sin
-- que nada las escriba ni las lea: `tipo`, `proceso_id`,
-- `consecuencias_potenciales`, `responsabilidades`,
-- `comunicacion_a_quien`, `afecta_material_controlado` e
-- `impacto_trazabilidad`. Borrarlas sería la única parte irreversible de
-- todo esto, y lo que se pidió es sacarlas del formulario.
--
-- OJO CON UNA CONSECUENCIA QUE NO SE VE. La política `cambios_edicion`
-- es `es_admin_sgc() or es_direccion() or responsable_id = auth.uid() or
-- es_responsable_de_proceso(proceso_id)`. Al dejar de preguntar el
-- proceso, ese cuarto camino deja de conceder nada: quien responde un
-- proceso ya no edita por eso los cambios de su proceso, solo los que
-- tenga como Responsable del cambio. La política no se toca —el
-- predicado sigue siendo correcto, lo que cambia es que el dato que lee
-- va a estar vacío— pero queda dicho, porque es un permiso que se
-- angosta sin que ninguna pantalla lo diga.

-- ---------------------------------------------------------------------
-- 1. Lo que deja de pedirse pasa a admitir nulo
-- ---------------------------------------------------------------------
--
-- `consecuencias_potenciales` se unifica con el propósito en un solo
-- campo, que escribe `proposito`. `responsabilidades` sale: el
-- Responsable del cambio ya dice quién responde. `comunicacion_a_quien`
-- lo reemplaza `comunicacion_destinatarios`, que admite varios.

alter table public.cambios
  alter column consecuencias_potenciales drop not null,
  alter column responsabilidades drop not null,
  alter column comunicacion_a_quien drop not null;

-- ---------------------------------------------------------------------
-- 2. El plan de comunicación admite varios destinatarios
-- ---------------------------------------------------------------------
--
-- ES UN ARREGLO Y NO UNA TABLA HIJA, siguiendo a
-- `nc_acciones.informados_ids`: son textos sueltos sin nada colgando, no
-- entidades con vida propia. Y es texto libre y no una referencia a
-- `usuarios` porque a quién se le comunica un cambio suele ser un área
-- entera —«Depósito», «todo el piso de venta»— y no una persona con
-- perfil.
--
-- El `CHECK` solo cuenta: que haya al menos uno. El largo mínimo de cada
-- destinatario lo valida la acción de servidor, porque un `CHECK` no
-- admite subconsultas y recorrer el arreglo adentro de uno no se puede
-- escribir sin una función. `array_length` de un arreglo vacío devuelve
-- NULL, no 0, de ahí el `coalesce`.

alter table public.cambios
  add column if not exists comunicacion_destinatarios text[] not null default '{}';

alter table public.cambios drop constraint if exists cambios_destinatarios_al_menos_uno;
alter table public.cambios add constraint cambios_destinatarios_al_menos_uno
  check (coalesce(array_length(comunicacion_destinatarios, 1), 0) >= 1);

-- ---------------------------------------------------------------------
-- 3. Cómo se sigue y cómo se evalúa la eficacia
-- ---------------------------------------------------------------------
--
-- Lo que había era el indicador, el criterio de éxito y la fecha de
-- revisión: qué se mide, contra qué, y cuándo se miran los resultados.
-- Faltaba CÓMO. Calidad pidió tres campos separados y los tres
-- obligatorios.
--
-- REVISAR LOS RESULTADOS Y EVALUAR LA EFICACIA SON DOS MOMENTOS, y por
-- eso son dos fechas. En la primera se mira si el indicador dio lo que
-- se esperaba; en la segunda, si el cambio sirvió. Un cambio puede dar
-- bien el indicador y no haber servido para nada, que es exactamente lo
-- que la evaluación de eficacia existe para detectar. Juntarlas en una
-- habría ahorrado un campo y perdido la distinción.
--
-- NO SE EXIGE QUE UNA FECHA VAYA DESPUÉS DE LA OTRA. Lo normal es que la
-- eficacia se evalúe después de revisar los resultados, pero imponerlo
-- sería inventar una regla que Calidad no pidió y que rechazaría un caso
-- legítimo.

alter table public.cambios
  add column if not exists seguimiento_metodo text,
  add column if not exists eficacia_metodo text,
  add column if not exists fecha_evaluacion_eficacia date;

update public.cambios
set seguimiento_metodo = coalesce(seguimiento_metodo, 'Sin declarar'),
    eficacia_metodo = coalesce(eficacia_metodo, 'Sin declarar'),
    fecha_evaluacion_eficacia = coalesce(fecha_evaluacion_eficacia, fecha_revision)
where seguimiento_metodo is null
   or eficacia_metodo is null
   or fecha_evaluacion_eficacia is null;

alter table public.cambios
  alter column seguimiento_metodo set not null,
  alter column eficacia_metodo set not null,
  alter column fecha_evaluacion_eficacia set not null;

alter table public.cambios drop constraint if exists cambios_seguimiento_metodo_largo;
alter table public.cambios add constraint cambios_seguimiento_metodo_largo
  check (length(trim(seguimiento_metodo)) >= 10);

alter table public.cambios drop constraint if exists cambios_eficacia_metodo_largo;
alter table public.cambios add constraint cambios_eficacia_metodo_largo
  check (length(trim(eficacia_metodo)) >= 10);

comment on column public.cambios.comunicacion_destinatarios is
  'A quiénes se comunica el cambio. Reemplaza a comunicacion_a_quien, que '
  'admitía uno solo y queda sin uso.';
comment on column public.cambios.seguimiento_metodo is
  'Cómo se hará el seguimiento y se revisarán los resultados.';
comment on column public.cambios.eficacia_metodo is
  'Cómo se evaluará la eficacia del cambio, en fecha_evaluacion_eficacia.';
