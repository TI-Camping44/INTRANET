-- Oscarin para todos
--
-- Qué cambia: Oscarin deja de ser una prueba de un grupo nombrado. Entra todo el que tiene perfil activo en la Intranet
-- (es decir, ya ingresó con Google), y la tarjeta de Aplicaciones la ven todos los roles.
--
-- Por qué alcanza: lo que cada uno ve no lo decide esta lista sino sus accesos en cada sistema —RLS en la Intranet,
-- bi.usuarios en ventas, su usuario de Odoo cruzado con la matriz de su puesto, Hansa y flota por su rol—, y los sueldos
-- están cerrados para todos. Pedido de Facundo Colman, 19/12/2026.
--
-- oscarin_usuarios queda para EXCLUIR: una fila con activo = false le cierra Oscarin a esa persona, y odoo = false le
-- quita solo Odoo en vivo. Ya no hace falta dar de alta a nadie.

create or replace function public.oscarin_mi_acceso()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('puede', coalesce(o.activo, true), 'odoo', coalesce(o.odoo, true), 'nombre', u.nombre_completo)
                     from usuarios u left join oscarin_usuarios o on o.correo = u.correo
                    where u.correo = lower(auth.jwt() ->> 'email') and u.activo),
                  jsonb_build_object('puede', false, 'odoo', false));
$$;

drop trigger if exists oscarin_usuarios_sincroniza_aplicacion on public.oscarin_usuarios;
drop function if exists public.oscarin_sincronizar_aplicacion();

update public.aplicaciones
   set roles_visibles = '{administrador_sgc,responsable_proceso,colaborador,auditor,direccion,vendedor}',
       usuarios_visibles = '{}',
       nombre = 'Oscarin · Consulta General',
       descripcion = 'Pregúntele a Oscarin lo que quiera de Camping 44 y Vitalica, con sus palabras: ventas, stock, Odoo, la Intranet, Hansa y flota. Ve lo mismo que usted puede ver en cada sistema.'
 where url = 'https://oscarin-c44.vercel.app';
