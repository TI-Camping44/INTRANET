-- El cambio deja de preguntar el plan de comunicación y la eficacia.
--
-- Segunda vuelta de Calidad sobre el alta de Planificación y Gestión de
-- Cambios, el mismo 14 de diciembre y unas horas después de
-- `20261214000100`. Carlos pidió tres cosas: que salga el plan de
-- comunicación entero, que salga la fecha de evaluación de la eficacia y
-- que salga cómo se evaluará la eficacia.
--
-- ES UNA VUELTA ATRÁS DE LO QUE SE AGREGÓ HOY MISMO, y queda dicho: las
-- dos columnas de eficacia entraron en la migración anterior porque
-- Calidad las había pedido, y en el mismo día Calidad decidió que no
-- corresponde preguntarlas al registrar. Es el mismo movimiento que tuvo
-- «Material controlado» en el reclamo, que entró y salió el 12 de
-- octubre. No se borra nada: las columnas quedan.
--
-- POR QUÉ HACE FALTA ESTA MIGRACIÓN Y NO ALCANZA CON SACAR LOS CAMPOS DE
-- LA PANTALLA. `comunicacion_cuando`, `comunicacion_canal`,
-- `eficacia_metodo` y `fecha_evaluacion_eficacia` son `not null`, y
-- `comunicacion_destinatarios` lleva un `CHECK` que exige al menos un
-- destinatario. Un formulario que deja de mandarlos contra una base que
-- los sigue exigiendo da un alta que falla siempre: ningún cambio se
-- podría volver a registrar. Esto se corrige acá, no editando
-- `20261214000100`, que ya está aplicada.
--
-- SIGUE SIN HABER UN SOLO CAMBIO CARGADO —`select count(*) from cambios`
-- da 0, verificado antes de escribir esto—, así que soltar las
-- restricciones no deja ninguna fila a medias.

-- ---------------------------------------------------------------------
-- 1. El plan de comunicación deja de exigirse
-- ---------------------------------------------------------------------
--
-- `comunicacion_destinatarios` conserva su `not null` y su default
-- `'{}'`: un arreglo vacío es un valor correcto y quiere decir «no se
-- declaró a nadie». Lo que sale es el `CHECK` que exigía al menos uno.
-- `comunicacion_cuando` y `comunicacion_canal` vienen `not null` desde
-- `20260925000400` y pasan a admitir nulo.

alter table public.cambios drop constraint if exists cambios_destinatarios_al_menos_uno;

alter table public.cambios
  alter column comunicacion_cuando drop not null,
  alter column comunicacion_canal drop not null;

-- ---------------------------------------------------------------------
-- 2. La eficacia deja de declararse al registrar
-- ---------------------------------------------------------------------
--
-- `fecha_revision` NO se toca: la revisión de los resultados sigue
-- siendo obligatoria y es lo que convierte esto en un seguimiento y no
-- en un aviso. Lo que sale es el segundo momento, el de la eficacia.
--
-- El resultado de la eficacia se sigue cargando al cerrar el cambio, por
-- `cambiarEstadoCambio()`: `resultado`, `seguimiento_observacion`,
-- `fecha_seguimiento` y `decision` no cambian. Lo que se deja de pedir
-- por adelantado es con qué método y en qué fecha se va a evaluar.

alter table public.cambios drop constraint if exists cambios_eficacia_metodo_largo;

alter table public.cambios
  alter column eficacia_metodo drop not null,
  alter column fecha_evaluacion_eficacia drop not null;

comment on column public.cambios.comunicacion_destinatarios is
  'A quiénes se comunica el cambio. Salió del alta el 14 de diciembre, '
  'junto con comunicacion_cuando y comunicacion_canal: hoy nada la escribe.';

comment on column public.cambios.eficacia_metodo is
  'Cómo se evaluará la eficacia. Salió del alta el 14 de diciembre, el '
  'mismo día que entró: hoy nada la escribe.';

comment on column public.cambios.fecha_evaluacion_eficacia is
  'Cuándo se evaluará la eficacia. Salió del alta el 14 de diciembre, el '
  'mismo día que entró: hoy nada la escribe.';
