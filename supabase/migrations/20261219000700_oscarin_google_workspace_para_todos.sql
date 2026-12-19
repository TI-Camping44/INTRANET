-- Oscarin: Google Workspace para todos
--
-- Qué cambia: cualquiera que entra a Oscarin puede conectar su Gmail, Drive, Hojas de cálculo y Calendar (solo lectura).
-- Pedido de Facundo Colman, 19/12/2026. Cada persona tiene que autorizarlo ella misma con su cuenta de Google, y Oscarin ve
-- solo lo que esa persona ya puede abrir. Para quitárselo a alguien: una fila en oscarin_usuarios con google_workspace = false.
alter table public.oscarin_usuarios alter column google_workspace set default true;
update public.oscarin_usuarios set google_workspace = true;

create or replace function public.oscarin_mi_acceso()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('puede', coalesce(o.activo, true), 'odoo', coalesce(o.odoo, true), 'nombre', u.nombre_completo,
                                             'google_workspace', coalesce(o.google_workspace, true))
                     from usuarios u left join oscarin_usuarios o on o.correo = u.correo
                    where u.correo = lower(auth.jwt() ->> 'email') and u.activo),
                  jsonb_build_object('puede', false, 'odoo', false, 'google_workspace', false));
$$;
