-- Martín Benítez ve el Tablero de Marketing, que es suyo.
--
-- La tarjeta la ven `direccion` y `responsable_proceso`, y el perfil de
-- Martín tiene rol `colaborador`, así que **quien armó el tablero era
-- justamente quien no podía abrirlo desde la intranet**. Salió a la luz
-- el 14 de diciembre, cuando pasó el enlace para que se cargara sin
-- saber que ya estaba cargado: no lo veía.
--
-- SE RESUELVE NOMBRÁNDOLO, NO CAMBIÁNDOLE EL ROL. Es la misma excepción
-- que ya llevan el EBITDA, los dos Márgenes de Venta, la Planilla
-- Financiera y el Reporte de Cobranzas con Eduardo Kemper: el rol
-- gobierna todo el sistema y un enlace a un tablero es otra cosa.
-- `usuarios_visibles` se suma a `roles_visibles`, no lo reemplaza, así
-- que Dirección y los responsables de proceso la siguen viendo igual.
--
-- Y VALE LA ADVERTENCIA DE SIEMPRE: lo que correspondería revisar es el
-- rol de Martín, no seguir sumando nombres a las tarjetas.
--
-- Se guarda el uuid y no el correo, como en `20261124000100`: el
-- repositorio es público.

update public.aplicaciones
set usuarios_visibles =
      array(
        select distinct u
        from unnest(
          coalesce(usuarios_visibles, '{}'::uuid[])
          || array['50f3637e-8485-40f8-bcc4-292f106ab012']::uuid[]
        ) as u
      )
where nombre = 'Tablero de Marketing';
