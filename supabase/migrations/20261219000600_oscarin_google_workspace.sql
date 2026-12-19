-- Oscarin lee el Google Workspace de quien pregunta (prueba)
--
-- Qué agrega: la columna oscarin_usuarios.google_workspace, que habilita a una persona a conectar su Gmail, Drive,
-- Hojas de cálculo y Calendar a Oscarin, y la expone en oscarin_mi_acceso().
--
-- Cómo funciona: la persona autoriza con su cuenta de Google, en solo lectura; el permiso queda en SU navegador y viaja con
-- cada pregunta. La base no guarda ningún permiso de Google, y Oscarin ve únicamente lo que esa persona ya puede abrir.
-- Arranca solo con Facundo Colman (19/12/2026); a los demás se los habilita con esta columna.
alter table public.oscarin_usuarios add column if not exists google_workspace boolean not null default false;

create or replace function public.oscarin_mi_acceso()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('puede', coalesce(o.activo, true), 'odoo', coalesce(o.odoo, true), 'nombre', u.nombre_completo,
                                             'google_workspace', coalesce(o.google_workspace, false))
                     from usuarios u left join oscarin_usuarios o on o.correo = u.correo
                    where u.correo = lower(auth.jwt() ->> 'email') and u.activo),
                  jsonb_build_object('puede', false, 'odoo', false, 'google_workspace', false));
$$;

insert into public.oscarin_usuarios (empresa_id, correo, nombre, odoo, activo, google_workspace)
values ('11111111-1111-4111-8111-111111111111', 'facundocolman@camping44.com.py', 'Facundo Gabriel Colman Vera', true, true, true)
on conflict (correo) do update set google_workspace = true;
