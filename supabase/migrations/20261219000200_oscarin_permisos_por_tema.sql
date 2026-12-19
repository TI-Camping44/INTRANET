-- Oscarin: permisos por tema sensible, por persona
--
-- Qué agrega: oscarin_usuarios.permisos, la lista de temas sensibles que cada persona puede consultar.
--   direccion  → todo lo financiero (cobranzas, saldos, pagos, Tesorería, Comex) y Odoo en vivo completo.
--   cobranzas  → cuentas por cobrar: facturas y notas de crédito de clientes, cobros y saldos de clientes,
--                en Odoo en vivo (solo esos modelos) y en los estados de cuenta de clientes de Hansa.
--   tesoreria  → las tablas de Tesorería que su usuario ya ve.
--   comex      → las tablas de Comex que su usuario ya ve.
--
-- Por qué: lo financiero no es «Dirección sí, el resto no». La encargada de cobranzas tiene que ver
-- cobranzas y nada más (pedido de Facundo del 19/12). Los sueldos no están en ningún tema: no se dan a nadie.
alter table public.oscarin_usuarios add column if not exists permisos text[] not null default '{}';
alter table public.oscarin_usuarios drop constraint if exists oscarin_usuarios_permisos_validos;
alter table public.oscarin_usuarios add constraint oscarin_usuarios_permisos_validos
  check (permisos <@ array['direccion','cobranzas','tesoreria','comex']::text[]);

update public.oscarin_usuarios set permisos = array['direccion'] where odoo;

create or replace function public.oscarin_mi_acceso()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('puede', true, 'odoo', o.odoo, 'nombre', o.nombre, 'permisos', to_jsonb(o.permisos))
                     from oscarin_usuarios o
                    where o.correo = lower(auth.jwt() ->> 'email') and o.activo),
                  jsonb_build_object('puede', false, 'odoo', false, 'permisos', '[]'::jsonb));
$$;
revoke all on function public.oscarin_mi_acceso() from public, anon;
grant execute on function public.oscarin_mi_acceso() to authenticated;

insert into public.oscarin_usuarios (empresa_id, correo, nombre, odoo, permisos)
select empresa_id, 'aliciaortiz@camping44.com.py', 'Alicia Ortiz', false, array['cobranzas']
  from public.oscarin_usuarios where correo = 'facundocolman@camping44.com.py'
on conflict (correo) do update set activo = true, permisos = excluded.permisos;
