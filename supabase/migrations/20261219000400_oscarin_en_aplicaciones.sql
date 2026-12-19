-- Oscarin en Aplicaciones
--
-- Qué agrega: la tarjeta «Oscarin · Consulta General» (oscarin-c44.vercel.app) en Aplicaciones → Para toda la empresa,
-- y un disparador que mantiene a quién se le muestra.
--
-- Por qué así: la tarjeta la ve exactamente la gente habilitada en oscarin_usuarios, nombrada en usuarios_visibles y sin
-- ningún rol: con roles, la verían personas a las que la app después les responde «su cuenta no está habilitada». Para
-- no tener que acordarse de tocar dos lugares, cada alta, baja o cambio en oscarin_usuarios recalcula la lista.
-- Solo entra quien ya ingresó a la Intranet: usuarios_visibles guarda ids de usuarios, que no existen antes del primer ingreso.
create or replace function public.oscarin_sincronizar_aplicacion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update aplicaciones a
     set usuarios_visibles = coalesce((select array_agg(u.id order by u.id)
                                          from oscarin_usuarios o join usuarios u on u.correo = o.correo
                                         where o.activo), '{}')
   where a.url = 'https://oscarin-c44.vercel.app';
  return null;
end $$;

insert into public.aplicaciones (empresa_id, nombre, descripcion, url, publico, orden, roles_visibles, usuarios_visibles,
                                 empresa_de_la_aplicacion_id, departamento_que_resuelve, tipo, creado_por)
select e.id, 'Oscarin · Consulta General',
       'Pregúntele a Oscarin lo que quiera de Camping 44 y Vitalica, con sus palabras: ventas, stock, Odoo, la Intranet, Hansa y flota. Ve lo mismo que usted puede ver. En prueba.',
       'https://oscarin-c44.vercel.app', 'general', 0, '{}', '{}', null, null, 'herramienta',
       (select id from public.usuarios where correo = 'facundocolman@camping44.com.py')
  from public.empresas e where e.nombre ilike 'Camping 44%'
   and not exists (select 1 from public.aplicaciones where url = 'https://oscarin-c44.vercel.app')
 limit 1;

drop trigger if exists oscarin_usuarios_sincroniza_aplicacion on public.oscarin_usuarios;
create trigger oscarin_usuarios_sincroniza_aplicacion after insert or update or delete on public.oscarin_usuarios
  for each statement execute function public.oscarin_sincronizar_aplicacion();

-- Primera carga de la lista
update public.oscarin_usuarios set activo = activo;
